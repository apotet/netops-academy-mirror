import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type PointerEvent, type SetStateAction } from 'react';

export type GraphPoint = { x: number; y: number };
export type GraphBox = GraphPoint & { width: number; height: number };
type Camera = GraphBox & { zoom: number };
type Gesture = {
  id: number;
  start: GraphPoint;
  target: { node?: string; link?: number };
  origin?: GraphPoint;
  camera: Camera;
  unit: number;
  moved: boolean;
};

const distance = (a: GraphPoint, b: GraphPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: GraphPoint, b: GraphPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const eventPoint = (event: { clientX: number; clientY: number }) => ({ x: event.clientX, y: event.clientY });

export function useTopologyViewport(
  initialBox: GraphBox,
  nodes: Readonly<Record<string, GraphPoint>>,
  setPositions: Dispatch<SetStateAction<Record<string, GraphPoint>>>,
  selectNode: (id: string) => void,
  selectLink: (index: number) => void,
  commitPosition: (node: string, point: GraphPoint) => void,
  clearPositions: () => void,
  fullscreen: boolean,
  maxFitScale?: number,
) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [camera, setCamera] = useState<Camera | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const fingers = useRef(new Map<number, GraphPoint>());
  const pinching = useRef(false);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || maxFitScale === undefined) return;
    function measure() {
      if (!svg) return;
      const { width, height } = svg.getBoundingClientRect();
      setViewportSize((previous) => previous.width === width && previous.height === height ? previous : { width, height });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [fullscreen, maxFitScale]);

  const naturalScale = Math.min(viewportSize.width / initialBox.width, viewportSize.height / initialBox.height);
  // Grow both dimensions together so fitting cannot change an intrinsic SVG layout's aspect ratio.
  const inset = maxFitScale === undefined ? 1 : Math.max(1, naturalScale / maxFitScale);
  const fitWidth = initialBox.width * inset;
  const fitHeight = initialBox.height * inset;
  const fitScale = naturalScale / inset;
  const maxZoom = maxFitScale === undefined ? 5 : Math.min(2, fitScale > 0 ? 2 / fitScale : 2);
  const fittedCamera = {
    x: initialBox.x - (fitWidth - initialBox.width) / 2,
    y: initialBox.y - (fitHeight - initialBox.height) / 2,
    width: fitWidth,
    height: fitHeight,
    zoom: 1,
  };
  const view = camera ?? fittedCamera;

  function screenToGraph(point: GraphPoint) {
    const matrix = svgRef.current?.getScreenCTM();
    const inverse = matrix?.inverse();
    return inverse ? new DOMPoint(point.x, point.y).matrixTransform(inverse) : point;
  }

  function zoomBy(factor: number, anchor?: GraphPoint, nextAnchor = anchor) {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    const center = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    const start = screenToGraph(anchor ?? center);
    const end = screenToGraph(nextAnchor ?? center);
    setCamera((previous) => {
      const current = previous ?? fittedCamera;
      const zoom = Math.max(0.25, Math.min(maxZoom, current.zoom * factor));
      const ratio = current.zoom / zoom;
      return {
        x: start.x + (current.x - end.x) * ratio,
        y: start.y + (current.y - end.y) * ratio,
        width: current.width * ratio,
        height: current.height * ratio,
        zoom,
      };
    });
  }

  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy;
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? svg.clientHeight : 1;
      zoomRef.current(Math.exp(-event.deltaY * units * 0.0015), eventPoint(event));
    };
    svg.addEventListener('wheel', wheel, { passive: false });
    return () => svg.removeEventListener('wheel', wheel);
  });

  function onPointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    const start = eventPoint(event);
    if (event.pointerType === 'touch') {
      fingers.current.set(event.pointerId, start);
      if (fingers.current.size > 1) {
        gesture.current = null;
        pinching.current = true;
      }
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pinching.current || gesture.current) return;
    const element = (event.target as Element).closest<SVGElement>('[data-topology-node], [data-topology-link]');
    const node = element?.dataset.topologyNode;
    const link = element?.dataset.topologyLink;
    gesture.current = {
      id: event.pointerId,
      start,
      target: { node, link: link === undefined ? undefined : Number(link) },
      origin: node ? nodes[node] : undefined,
      camera: view,
      unit: screenToGraph({ x: start.x + 1, y: start.y }).x - screenToGraph(start).x,
      moved: false,
    };
  }

  function onPointerMove(event: PointerEvent<SVGSVGElement>) {
    const point = eventPoint(event);
    if (fingers.current.has(event.pointerId)) {
      const before = Array.from(fingers.current.values());
      fingers.current.set(event.pointerId, point);
      if (pinching.current && before.length === 2) {
        const after = Array.from(fingers.current.values());
        const separation = distance(before[0], before[1]);
        if (separation > 0) {
          zoomBy(distance(after[0], after[1]) / separation, midpoint(before[0], before[1]), midpoint(after[0], after[1]));
        }
        return;
      }
    }

    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    if (!current.moved && distance(current.start, point) < 4) return;
    current.moved = true;
    const x = (point.x - current.start.x) * current.unit;
    const y = (point.y - current.start.y) * current.unit;
    const { node, link } = current.target;
    if (node && current.origin) {
      const origin = current.origin;
      setCamera((previous) => previous ?? current.camera);
      setPositions((previous) => ({ ...previous, [node]: { x: origin.x + x, y: origin.y + y } }));
    } else if (link === undefined) {
      setCamera({ ...current.camera, x: current.camera.x - x, y: current.camera.y - y });
    }
  }

  function endPointer(event: PointerEvent<SVGSVGElement>) {
    fingers.current.delete(event.pointerId);
    if (fingers.current.size === 0) pinching.current = false;
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    gesture.current = null;
    if (current.moved && current.target.node && current.origin && event.type === 'pointerup') {
      commitPosition(current.target.node, {
        x: current.origin.x + (event.clientX - current.start.x) * current.unit,
        y: current.origin.y + (event.clientY - current.start.y) * current.unit,
      });
    }
    if (event.type !== 'pointerup' || current.moved || distance(current.start, eventPoint(event)) >= 4) return;
    if (current.target.node) selectNode(current.target.node);
    if (current.target.link !== undefined) selectLink(current.target.link);
  }

  return {
    svgRef, view, zoomBy,
    fit: () => setCamera(maxFitScale === undefined ? fittedCamera : null),
    reset: () => { clearPositions(); setCamera(null); },
    pointerHandlers: { onPointerDown, onPointerMove, onPointerUp: endPointer, onPointerCancel: endPointer, onLostPointerCapture: endPointer },
  };
}
