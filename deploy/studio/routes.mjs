// Review only. Never emit a wildcard listener or install a site on the host.
export function previewRoute({host,port,ingress},listen=port+10000) {
  if (!/^[a-z0-9.-]+$/.test(host) ||
      ![port,listen].every(n=>Number.isInteger(n) && n>=1024 && n<=65535) ||
      port===listen || ![443,8443].includes(ingress)) throw Error('Invalid route');
  return `# Review only. Proposed upstream TLS port ${ingress} is NOT enabled.
server {
    listen 127.0.0.1:${listen} ssl;
    server_name ${host};
    ssl_certificate certs/${host}.crt;
    ssl_certificate_key certs/${host}.key;
    if ($ssl_server_name != ${host}) { return 421; }
    if ($http_host != ${host}) { return 421; }
    allow 127.0.0.1;
    deny all;
    access_log off;
    client_max_body_size 8m;
    gzip off;
    location / {
        proxy_pass http://127.0.0.1:${port};
        proxy_http_version 1.1;
        proxy_set_header Host ${host};
        proxy_set_header Connection "";
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-Host "";
        proxy_set_header X-Forwarded-For "";
        proxy_set_header Forwarded "";
        proxy_cache off;
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_redirect off;
        proxy_connect_timeout 3s;
    }
}
`;
}
