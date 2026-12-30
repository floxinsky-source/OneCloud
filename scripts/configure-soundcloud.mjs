import {writeFileSync} from "node:fs";
const clientId=process.env.SOUNDCLOUD_CLIENT_ID?.trim();
const origin=process.env.ONECLOUD_AUTH_URL?.trim();
if(clientId || origin) {
  if(!clientId || !/^[\w.-]{5,256}$/.test(clientId) || !origin) throw Error("Set both SOUNDCLOUD_CLIENT_ID and ONECLOUD_AUTH_URL");
  const endpoint=new URL(origin);
  if(endpoint.protocol!=="https:" || endpoint.username || endpoint.password || endpoint.pathname!=="/" || endpoint.search || endpoint.hash)
    throw Error("Expected an HTTPS origin");
  writeFileSync(new URL("../src/main/soundcloud-client.json",import.meta.url),JSON.stringify({clientId,authOrigin:endpoint.origin},null,2)+"\n");
}
