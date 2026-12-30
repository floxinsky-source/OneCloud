// Accept plain URLs, Markdown links and the text shared by mobile apps.
export const SC_LINK = /(?:^|[\s(<\[])(?:https?:\/\/)?(?:(?:www|m|on)\.)?soundcloud\.com\/[^\s<>"\]]+/i;

export function soundcloudLink(raw:string):URL {
  const input=raw.trim();
  const match=input.match(SC_LINK);
  if(!match || input.length>8192) throw new Error("Вставьте ссылку SoundCloud");
  const address=match[0].replace(/^[\s(<\[]/,"").replace(/[).,;!]+$/,"");
  const u=new URL(/^https?:/i.test(address)?address:"https://"+address);
  if(!/^(?:(?:www|m|on)\.)?soundcloud\.com$/i.test(u.hostname) || u.port || u.username || u.password)
    throw new Error("Вставьте ссылку SoundCloud");
  u.protocol="https:";
  u.hash="";
  if(u.hostname!=="on.soundcloud.com"){
    u.hostname="soundcloud.com";
    const secret=u.searchParams.get("secret_token");
    u.search="";
    if(secret)u.searchParams.set("secret_token",secret);
  }
  return u;
}
