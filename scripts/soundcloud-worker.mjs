// Deploy separately. Keep the secret and request bodies out of the desktop build and logs.
export default {
  async fetch(request, env) {
    const headers={"Content-Type":"application/json","Cache-Control":"no-store"};
    const fail=(status,error)=>Response.json({error},{status,headers});
    const url=new URL(request.url);
    if(url.pathname!=="/oauth/token" || url.search || request.method!=="POST")return fail(404,"not_found");
    if(!env.SOUNDCLOUD_CLIENT_ID || !env.SOUNDCLOUD_CLIENT_SECRET)return fail(503,"not_configured");
    if(request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded" ||
       !request.body || Number(request.headers.get("content-length"))>16384)return fail(400,"invalid_request");
    const reader=request.body.getReader();
    let size=0,text="";
    const decoder=new TextDecoder();
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>16384){await reader.cancel();return fail(413,"invalid_request")}
      text+=decoder.decode(value,{stream:true});
    }
    const input=new URLSearchParams(text+decoder.decode());
    if(input.get("client_id")!==env.SOUNDCLOUD_CLIENT_ID)return fail(400,"invalid_client");
    const grant=input.get("grant_type");
    const body=new URLSearchParams({client_id:env.SOUNDCLOUD_CLIENT_ID,client_secret:env.SOUNDCLOUD_CLIENT_SECRET});
    if(grant==="authorization_code"){
      const redirect="onecloud://auth/soundcloud";
      const verifier=input.get("code_verifier")||"";
      if(!input.get("code") || input.get("redirect_uri")!==redirect || !/^[a-zA-Z0-9._~-]{43,128}$/.test(verifier))
        return fail(400,"invalid_request");
      body.set("code",input.get("code"));
      body.set("code_verifier",verifier);
      body.set("redirect_uri",redirect);
    }else if(grant==="refresh_token" && input.get("refresh_token")){
      body.set("refresh_token",input.get("refresh_token"));
    }else return fail(400,"unsupported_grant_type");
    body.set("grant_type",grant);
    try{
      const response=await fetch("https://secure.soundcloud.com/oauth/token",{
        method:"POST",redirect:"error",headers:{Accept:"application/json"},body,signal:AbortSignal.timeout(12000)
      });
      const data=await response.json();
      if(!response.ok)return fail(response.status,["invalid_grant","invalid_client"].includes(data.error)?data.error:"exchange_failed");
      const {access_token,refresh_token,expires_in}=data;
      if(!access_token || !refresh_token)return fail(502,"exchange_failed");
      return Response.json({access_token,refresh_token,expires_in},{headers});
    }catch{return fail(502,"exchange_failed")}
  }
};
