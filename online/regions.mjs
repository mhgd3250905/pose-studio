// Fixed public origins. The origin listener port is never part of the browser URL.
export const regions = Object.freeze({
  cn: Object.freeze({ host: 'studio.uglyk.site', port: 8971, ingress: 443 }),
  global: Object.freeze({ host: 'studio.uuugk.win', port: 8972, ingress: 8443 }),
});
