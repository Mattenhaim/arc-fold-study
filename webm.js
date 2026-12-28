/* ARC/02 • original single-track WebM writer for timestamped VP8 frames.
   This is deliberately limited to one silent, constant-rate, progressive track.
   Do not feed it reordered frames, audio or pre-encoded movies. */
(function (root) {
  'use strict';
  const text = new TextEncoder();
  const bytes = (...parts) => {
    const result = new Uint8Array(parts.reduce((n,p) => n+p.length,0));
    let at = 0;
    for (const p of parts) { result.set(p,at); at += p.length; }
    return result;
  };
  function uint(n, width=1) {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('integer');
    while (n >= 256 ** width) width++;
    const result = new Uint8Array(width);
    for (let pos=width-1; pos>=0; pos--) { result[pos]=n%256; n=Math.floor(n/256); }
    return result;
  }
  function size(n) {
    let width=1;
    while (n >= 128 ** width - 1) width++; // All-ones denotes an unknown element length.
    if (width>6) throw new RangeError('segment too large');
    const head=uint(n,width); head[0] |= 1 << (8-width); return head;
  }
  function element(id,...parts) {
    const payload = parts.length===1 ? parts[0] : bytes(...parts);
    return bytes(uint(id),size(payload.length),payload);
  }
  const u=(id,n,width) => element(id,uint(n,width));
  const str=(id,s) => element(id,text.encode(s));
  const float=(id,n) => {
    const out = new Uint8Array(8);
    new DataView(out.buffer).setFloat64(0,n,false);
    return element(id,out);
  };
  const ts=(i,fps) => Math.round(i*1e6/fps);

  function mux(frames,{width,height,fps,count}) {
    if (frames.length!==count || count===0) throw Error('Missing encoded frames');
    const header=element(0x1a45dfa3,u(0x4286,1),u(0x42f7,1),u(0x42f2,4),u(0x42f3,8),
      str(0x4282,'webm'),u(0x4287,2),u(0x4285,2));
    const info=element(0x1549a966,u(0x2ad7b1,1000000),float(0x4489,count*1000/fps),
      str(0x4d80,'ARC Framewriter'),str(0x5741,'ARC 02'));
    const tracks=element(0x1654ae6b,element(0xae,u(0xd7,1),u(0x73c5,1),u(0x83,1),
      u(0x9c,0),str(0x86,'V_VP8'),u(0x23e383,Math.round(1e9/fps)),
      element(0xe0,u(0xb0,width),u(0xba,height))));
    const clusters=[];
    let blocks=[], start=0;
    const closeCluster=() => {
      if (blocks.length) clusters.push({start, data:element(0x1f43b675,u(0xe7,start),...blocks)});
      blocks=[];
    };
    for(let i=0;i<count;i++) {
      const f=frames[i];
      if (!f || !f.bytes.length || f.timestamp!==ts(i,fps) || (i===0 && !f.key)) throw Error('Non-contiguous VP8 frames');
      const ms=Math.round(f.timestamp/1000);
      if (f.key) { closeCluster(); start=ms; }
      if (ms-start>32767) throw Error('Long GOP');
      blocks.push(element(0xa3,[0x81],uint(ms-start,2),[f.key?128:0],f.bytes));
    }
    closeCluster();
    const seek=(id,offset) => element(0x4dbb,element(0x53ab,uint(id)),u(0x53ac,offset,4));
    function seekHead(infoAt,tracksAt,cuesAt) {
      return element(0x114d9b74,seek(0x1549a966,infoAt),seek(0x1654ae6b,tracksAt),seek(0x1c53bb6b,cuesAt));
    }
    const infoAt=seekHead(0,0,0).length, tracksAt=infoAt+info.length;
    let offset=tracksAt+tracks.length;
    const points=clusters.map(c=>{
      const point=element(0xbb,u(0xb3,c.start),element(0xb7,u(0xf7,1),u(0xf1,offset)));
      offset+=c.data.length;
      return point;
    });
    const index=element(0x1c53bb6b,...points);
    const preamble=seekHead(infoAt,tracksAt,offset);
    if(preamble.length!==infoAt) throw Error('Invalid seek table');
    return new Blob([header,uint(0x18538067),size(offset+index.length),preamble,info,tracks,
      ...clusters.map(c=>c.data),index],{type:'video/webm'});
  }
  async function encode(canvas, {fps,count,draw,progress,isCancelled}) {
    if (!root.VideoEncoder || !root.VideoFrame || !root.VideoEncoder.isConfigSupported) return null;
    const {width,height}=canvas;
    const config={codec:'vp8',width,height,bitrate:4900000,framerate:fps,latencyMode:'quality'};
    if (!(await root.VideoEncoder.isConfigSupported(config)).supported) return null;
    const chunks=[];
    let fault=null;
    const enc=new root.VideoEncoder({
      output(packet) {
        const data=new Uint8Array(packet.byteLength);
        packet.copyTo(data);
        chunks.push({timestamp:packet.timestamp,key:packet.type==='key',bytes:data});
      },
      error(e) { fault=e; }
    });
    const yieldUI=(ms=0)=>new Promise(resolve=>setTimeout(resolve,ms));
    const guard=()=>{
      if (isCancelled()) throw Error('cancelled');
      if (fault) throw fault;
    };
    try {
      enc.configure(config);
      for (let i=0;i<count;i++) {
        guard();
        while(enc.encodeQueueSize>=4) { await yieldUI(7); guard(); }
        draw(i);
        const timestamp=ts(i,fps);
        const f=new root.VideoFrame(canvas,{timestamp,duration:ts(i+1,fps)-timestamp});
        try { enc.encode(f,{keyFrame:i%(fps*2)===0}); } finally { f.close(); }
        if ((i+1)%6===0 || i===count-1) { progress(i+1); await yieldUI(); }
      }
      await enc.flush();
      guard();
      return mux(chunks,{width,height,fps,count});
    } finally { if (enc.state!=='closed') enc.close(); }
  }
  if (typeof module!=='undefined' && module.exports) module.exports={mux,ts};
  else root.ArcWebM=Object.freeze({encode});
})(globalThis);
