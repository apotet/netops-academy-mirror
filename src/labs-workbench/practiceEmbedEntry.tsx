import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LabsStudioApp } from './LabsStudioApp';
import './practiceEmbed.css';

export interface MountPracticeStudioOptions {
  readonly onRequestThemeToggle?: () => void;
}

export interface PracticeStudioHandle {
  readonly unmount: () => void;
}

export function mountPracticeStudio(
  container: HTMLElement,
  options?: MountPracticeStudioOptions
): PracticeStudioHandle {
  container.classList.add('netops-studio-embed');
  const root: Root = createRoot(container);
  root.render(
    <React.StrictMode>
      <LabsStudioApp
        embedded
        onRequestThemeToggle={options?.onRequestThemeToggle}
      />
    </React.StrictMode>
  );
  return {
    unmount: () => {
      root.unmount();
      container.classList.remove('netops-studio-embed');
    },
  };
}
