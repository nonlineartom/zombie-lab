// Local-only WebGL check of all eleven actual GLBs. Render into a private
// temporary Chrome profile. Nothing is sent outside the loopback browser.
import {createServer} from 'vite';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,mkdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const profile=await mkdtemp(join(tmpdir(),'zl-gaze-'));
const token=randomUUID(), out='../evidence/gaze';
await mkdir(out,{recursive:true});
let done,fail;
const finish=new Promise((ok,bad)=>{done=ok;fail=bad});
let renderer,server,timer,encoder;
const args=process.argv.slice(2);
const output=args.includes('target')?'target.mp4':args.includes('contact')?'compare-contact.mp4':args.includes('compare')?'compare.mp4':args.includes('attention')?'closeups-attention.mp4':'closeups.mp4';
try{
 server=await createServer({server:{host:'127.0.0.1',port:5388,strictPort:false,hmr:false,open:false,watch:null},
   plugins:[{name:'sheet',configureServer(vite){
    vite.middlewares.use('/'+token,async(req,res)=>{
      if(req.method==='GET'){
        res.setHeader('Content-Type','text/html');
        res.end('<!doctype html><title>Zombie Lab gaze test</title><script type="module">import {sheet} from "/tests/gaze-sheet-client.mjs";const send=(msg,data)=>fetch("/'+token+'?"+msg,{method:"POST",body:data}); sheet('+JSON.stringify(args)+',send).then(()=>send("done")).catch(e=>send("err",String(e.stack||e)))</script>');
      }else if(req.method==='POST'&&req.headers.origin==='http://'+req.headers.host){
        const msg=req.url.split('?')[1],data=[];
        for await(const c of req)data.push(c);
        const body=Buffer.concat(data);
        if(msg==='frame'){
          if(!encoder)encoder=spawn('ffmpeg',['-nostdin','-loglevel','error','-y','-f','image2pipe','-framerate','25','-vcodec','mjpeg','-i','-','-filter_threads','1','-vf','scale=896:504:flags=lanczos,format=yuv420p','-c:v','libx264','-threads','1','-profile:v','baseline','-preset','medium','-crf','21','-movflags','+faststart',join(out,output)],{stdio:['pipe','ignore','inherit']});
          if(!encoder.stdin.write(body))await once(encoder.stdin,'drain');
        }
        else if(msg==='done')done();
        else if(msg==='err')fail(new Error(String(body)));
        else if(msg==='log')console.log(String(body));
        else if(/^[\w.-]+$/.test(msg))await writeFile(join(out,msg),body);
        res.end('ok');
      }else res.writeHead(404).end();
    });
   }}]});
 await server.listen();
 renderer=spawn(process.env.CHROME??'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    ['--headless=new','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-background-networking','--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--mute-audio',server.resolvedUrls.local[0]+token],{stdio:'ignore'});
 renderer.on('error',fail);renderer.on('exit',()=>fail(Error('Renderer stopped')));
 timer=setTimeout(()=>fail(Error('WebGL timed out')),90000);
 await finish;
 if(encoder){encoder.stdin.end();const [code]=await once(encoder,'exit');if(code)throw Error('ffmpeg failed '+code)}
}finally{
 clearTimeout(timer);renderer?.kill();encoder?.kill();await server?.close();
 if(renderer&&renderer.exitCode==null&&renderer.signalCode==null)await Promise.race([once(renderer,'exit'),new Promise(r=>setTimeout(r,1500))]);
 await rm(profile,{force:true,recursive:true,maxRetries:4});
}
