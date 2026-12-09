import { DeviceState, VendorProfile } from '../../engine/types';

export const ciscoIosProfile: VendorProfile = {
  id: 'cisco-ios',
  displayName: 'Cisco IOS',
  capabilities: ['hostname', 'vlan', 'switchport-access', 'interface-admin', 'show-basic'],
  initialMode: { mode: 'exec' },
  prompt: (device: DeviceState) => {
    const host = device.hostname || 'Switch';
    const { mode, ifName, vlanId } = device.modeCtx;
    switch (mode) {
      case 'exec':
        return `${host}>`;
      case 'privileged':
        return `${host}#`;
      case 'config':
        return `${host}(config)#`;
      case 'config-if':
        return `${host}(config-if)#`;
      case 'config-vlan':
        return `${host}(config-vlan)#`;
      case 'config-line':
        return `${host}(config-line)#`;
      case 'config-router':
        return `${host}(config-router)#`;
      case 'config-router-af':
        return `${host}(config-router-af)#`;
      case 'config-dhcp':
        return `${host}(dhcp-config)#`;
      case 'config-vrf':
        return `${host}(config-vrf)#`;
      case 'config-vrf-af':
        return `${host}(config-vrf-af)#`;
      case 'config-cmap':
        return `${host}(config-cmap)#`;
      case 'config-pmap':
        return `${host}(config-pmap)#`;
      case 'config-pmap-c':
        return `${host}(config-pmap-c)#`;
      case 'config-applet':
        return `${host}(config-applet)#`;
      case 'config-tacacs':
        return `${host}(config-server-tacacs)#`;
      case 'config-vpc-domain':
        return `${host}(config-vpc-domain)#`;
      case 'config-lisp':
        return `${host}(config-router-lisp)#`;
      case 'config-system':
        return `${host}(config-system)#`;
      case 'config-sdwan':
        return `${host}(config-sdwan)#`;
      case 'config-gdoi':
        return `${host}(gdoi-group)#`;
      case 'config-mdt-subs':
        return `${host}(config-mdt-subs)#`;
      case 'config-archive':
        return `${host}(config-archive)#`;
      case 'config-red':
        return `${host}(config-red)#`;
      case 'config-srmpls':
        return `${host}(config-srmpls)#`;
      case 'config-rtr-v6':
        return `${host}(config-rtr)#`;
      case 'config-route-map':
        return `${host}(config-route-map)#`;
      case 'config-ikev2-prop':
        return `${host}(config-ikev2-proposal)#`;
      case 'config-ikev2-pol':
        return `${host}(config-ikev2-policy)#`;
      case 'config-crypto-prof':
        return `${host}(ipsec-profile)#`;
      case 'config-isakmp':
        return `${host}(config-isakmp)#`;
      case 'config-crypto-map':
        return `${host}(config-crypto-map)#`;
      case 'config-cp':
        return `${host}(config-cp)#`;
      case 'config-cmap-inspect':
        return `${host}(config-cmap)#`;
      case 'config-pmap-inspect':
        return `${host}(config-pmap)#`;
      case 'config-pmap-inspect-c':
        return `${host}(config-pmap-c)#`;
      case 'config-sec-zone-pair':
        return `${host}(config-sec-zone-pair)#`;
      case 'config-flow-exp':
        return `${host}(config-flow-exporter)#`;
      case 'config-flow-mon':
        return `${host}(config-flow-monitor)#`;
      case 'config-network-object':
        return `${host}(config-network-object)#`;
      case 'config-webvpn':
        return `${host}(config-webvpn)#`;
      case 'config-group-policy':
        return `${host}(config-group-policy)#`;
      case 'config-tunnel-general':
        return `${host}(config-tunnel-general)#`;
      case 'config-ngfw-policy':
        return `${host}(config-ngfw-policy)#`;
      case 'config-wlan':
        return `${host}(config-wlan)#`;
      case 'config-wireless-policy':
        return `${host}(config-wireless-policy)#`;
      case 'config-wireless-tag':
        return `${host}(config-policy-tag)#`;
      case 'config-wireless-flex':
        return `${host}(config-wireless-flex-profile)#`;
      default:
        return `${host}>`;
    }
  },
  messages: {
    invalid: "% Invalid input detected at '^' marker.",
    incomplete: '% Incomplete command.',
    needEnable: '% Privilege level insufficient. Use "enable".',
  },
};
