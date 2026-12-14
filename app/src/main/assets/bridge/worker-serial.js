// Adapted from Scarbrough1969/webserial-android, daa1218 (MIT).
/* Experimental dedicated-worker Web Serial relay, v2.1-preview.
 * Only installed on the already authorized top-level HTTPS document.
 * No worker requestPort, no new native grants, no WebUSB in workers.
 */
(function installWorkerSerial(g) {
  'use strict';
  const bridge = g.__trustedConfiguratorBridge;
  if (!bridge || !bridge.serial || !g.document || g.top !== g ||
      g.location.protocol !== 'https:' || !g.Worker || !g.MessageChannel ||
      g.__workerSerialRelayInstalled) return;
  g.__workerSerialRelayInstalled = true;
  const NativeWorker = g.Worker;
  const nativeTerminate = NativeWorker.prototype.terminate;
  const serial = bridge.serial;

  // This function is serialized as a self-contained worker bootstrap.
  function workerBootstrap(url, moduleWorker) {
    'use strict';
    const queued = [];
    function hold(e) { e.stopImmediatePropagation(); queued.push(e); }
    function init(e) {
      e.stopImmediatePropagation();
      self.removeEventListener('message', init, {capture:true});
      self.addEventListener('message', hold, {capture:true});
      const channel = e.data && e.data.port;
      if (!channel) throw new Error('Missing serial relay channel');
      let seq = 0;
      const pending = new Map(), ports = new Map();
      function rpc(op, args = {}) {
        return new Promise((resolve, reject) => {
          const id = ++seq;
          pending.set(id, {resolve, reject});
          try { channel.postMessage({id, op, args}); }
          catch (err) { pending.delete(id); reject(err); }
        });
      }
      class Port extends EventTarget {
        constructor(d) {
          super(); this._id = d.id; this._info = d.info;
          this._session = null; this._opening = false;
          this.onconnect = null; this.ondisconnect = null;
        }
        getInfo() { return {...this._info}; }
        get closed() { return !this._session; }
        get readable() {
          const s = this._session;
          if (!s || !s.active || s.readEnded) return null;
          if (s.readable) return s.readable;
          const epoch = {};
          s.readEpoch = epoch;
          const stream = new ReadableStream({
            start: c => { epoch.controller = c; },
            pull: async c => {
              // Only one underlying read at a time, even across cancel/reopen.
              // If a reader is canceled mid-read, the next reader receives
              // the pending chunk instead of silently losing serial data.
              if (!s.active || s.readEpoch !== epoch) return;
              const pending = s.pendingRead || (s.pendingRead = s.reader.read());
              try {
                const result = await pending;
                if (!s.active || s.readEpoch !== epoch) return;
                if (s.pendingRead === pending) s.pendingRead = null;
                if (result.done) {
                  s.readEnded = true; s.readable = null;
                  c.close();
                } else c.enqueue(result.value);
              } catch (error) {
                if (!s.active || s.readEpoch !== epoch) return;
                s.pendingRead = null; s.readEnded = true; s.readable = null;
                c.error(error);
              }
            },
            cancel: () => {
              // Cancel only this logical stream. The physical reader remains
              // available for the next CLI/RPC phase.
              if (s.readEpoch === epoch) {
                s.readEpoch = null; s.readable = null;
              }
            }
          }, {highWaterMark:0});
          s.readable = stream;
          return stream;
        }
        get writable() {
          const s = this._session;
          if (!s || !s.active || s.writeEnded) return null;
          if (s.writable) return s.writable;
          const epoch = {};
          s.writeEpoch = epoch;
          function finish() {
            if (s.writeEpoch === epoch) {
              s.writeEpoch = null; s.writable = null;
            }
          }
          s.writable = new WritableStream({
            write: async chunk => {
              if (!s.active || s.writeEpoch !== epoch) throw new DOMException('Serial stream closed','InvalidStateError');
              try { await s.writer.write(chunk); }
              catch (error) { s.writeEnded = true; finish(); throw error; }
            },
            close: finish,
            abort: finish
          });
          return s.writable;
        }
        async open(options) {
          if (this._session || this._opening) throw new DOMException('The port is already open','InvalidStateError');
          this._opening = true;
          try {
            const s = await rpc('open', {id:this._id, options});
            this._session = {
              active:true, reader:s.readable.getReader(), writer:s.writable.getWriter(),
              pendingRead:null, readable:null, writable:null, readEpoch:null, writeEpoch:null,
              readEnded:false, writeEnded:false
            };
          } finally { this._opening = false; }
        }
        _endSession() {
          const s = this._session;
          this._session = null;
          if (!s) return;
          s.active = false;
          if (s.readEpoch) {
            try { s.readEpoch.controller.close(); } catch (_) {}
          }
          // Never wait for remote cancellation before asking native to close.
          // Best effort only; the native close also shuts down the USB session.
          s.reader.cancel().catch(()=>{}).finally(()=>{try{s.reader.releaseLock();}catch(_){}});
          s.writer.abort().catch(()=>{}).finally(()=>{try{s.writer.releaseLock();}catch(_){}});
        }
        async close() {
          if (!this._session) return;
          try { await rpc('close',{id:this._id}); } finally { this._endSession(); }
        }
        setSignals(signals) { return rpc('setSignals',{id:this._id,signals}); }
        getSignals() { return rpc('getSignals',{id:this._id}); }
      }
      function portFor(d) {
        if (!ports.has(d.id)) ports.set(d.id, new Port(d));
        return ports.get(d.id);
      }
      class Serial extends EventTarget {
        constructor() { super(); this.onconnect = null; this.ondisconnect = null; }
        async getPorts(options) { return (await rpc('getPorts',{options})).map(portFor); }
      }
      const api = new Serial();
      channel.onmessage = ({data:m}) => {
        if (m.event) {
          const port = portFor(m.port);
          if (m.event === 'disconnect') port._endSession();
          // Port events use the port as target; navigator-level event carries port.
          const pe = new Event(m.event);
          port.dispatchEvent(pe);
          if (typeof port['on'+m.event] === 'function') port['on'+m.event](pe);
          const se = new Event(m.event);
          Object.defineProperty(se,'port',{value:port});
          api.dispatchEvent(se);
          if (typeof api['on'+m.event] === 'function') api['on'+m.event](se);
          return;
        }
        const p = pending.get(m.id); if (!p) return; pending.delete(m.id);
        if (m.ok) p.resolve(m.result);
        else p.reject(new DOMException(m.message || 'USB relay failed',m.name || 'NetworkError'));
      };
      // The original WebView does not provide Web Serial in dedicated workers.
      Object.defineProperty(navigator,'serial',{value:api,configurable:true});
      self.SerialPort = Port;
      function ready() {
        self.removeEventListener('message',hold,{capture:true});
        for (const m of queued) self.dispatchEvent(new MessageEvent('message',{
          data:m.data,ports:m.ports,origin:m.origin,lastEventId:m.lastEventId,source:m.source
        }));
        queued.length=0;
      }
      if (moduleWorker) import(url).then(ready).catch(err => { setTimeout(()=>{throw err;},0); });
      else {
        const originalImport = self.importScripts.bind(self);
        self.importScripts = (...urls) => originalImport(...urls.map(x=>new URL(x,url).href));
        originalImport(url); ready();
      }
    }
    self.addEventListener('message',init,{capture:true,once:true});
  }

  function RelayWorker(input, options) {
    if (!new.target) throw new TypeError('Worker requires new');
    const url = new URL(input, g.document.baseURI);
    // Preserve native behavior for blob/data/cross-origin workers and subframes.
    if (url.protocol !== 'https:' || url.origin !== g.location.origin ||
        (options && options.type && !['classic','module'].includes(options.type)))
      return new NativeWorker(input,options);
    const source = '(' + workerBootstrap.toString() + ')(' + JSON.stringify(url.href) + ',' +
      JSON.stringify(!!(options && options.type === 'module')) + ');';
    const blob = URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    let worker;
    try { worker = new NativeWorker(blob,options); }
    catch (error) { URL.revokeObjectURL(blob); return new NativeWorker(input,options); }
    const channel = new MessageChannel();
    const ids = new Map(), byId = new Map(), owned = new Set(), opening = new Set();
    let stopped = false, next = 0;
    function descriptor(port) {
      if (!ids.has(port)) { const id = ++next; ids.set(port,id); byId.set(id,port); }
      return {id:ids.get(port),info:port.getInfo()};
    }
    function emit(type,event) {
      const p = event.target;
      if (ids.has(p)) channel.port1.postMessage({event:type,port:descriptor(p)});
      if (type === 'disconnect') owned.delete(p);
    }
    const onConnect = e => emit('connect',e), onDisconnect = e => emit('disconnect',e);
    serial.addEventListener('connect',onConnect);
    serial.addEventListener('disconnect',onDisconnect);
    function cleanup() {
      if (stopped) return; stopped = true;
      URL.revokeObjectURL(blob);
      serial.removeEventListener('connect',onConnect);
      serial.removeEventListener('disconnect',onDisconnect);
      channel.port1.close();
      for (const p of owned) Promise.resolve(p.close()).catch(()=>{});
      owned.clear();
      g.removeEventListener('pagehide',cleanup);
    }
    channel.port1.onmessage = async ({data:m}) => {
      if (stopped || !m || !Number.isSafeInteger(m.id)) return;
      const a = m.args || {}; let result, transfer=[];
      try {
        if (m.op === 'getPorts') {
          let ports = await serial.getPorts();
          const filters = a.options && a.options.filters;
          if (Array.isArray(filters) && filters.length) ports = ports.filter(p=>filters.some(f=>{
            const i=p.getInfo(); return (f.usbVendorId===undefined || f.usbVendorId===i.usbVendorId) &&
              (f.usbProductId===undefined || f.usbProductId===i.usbProductId);
          }));
          result = ports.map(descriptor);
        } else {
          const p = byId.get(a.id);
          // Revalidate the existing grant; do not accept a raw native handle.
          if (!p || !(await serial.getPorts()).includes(p)) throw new DOMException('Port not authorized','NotAllowedError');
          if (stopped) return;
          if (m.op === 'open') {
            if (owned.has(p) || opening.has(p)) throw new DOMException('Already open','InvalidStateError');
            const opts = {...a.options};
            opening.add(p);
            try { await p.open(opts); } finally { opening.delete(p); }
            if (stopped) { await p.close(); return; }
            owned.add(p);
            result={readable:p.readable,writable:p.writable}; transfer=[result.readable,result.writable];
          } else {
            if (!owned.has(p)) throw new DOMException('Port not opened by this worker','InvalidStateError');
            if (m.op==='close') { await p.close(); owned.delete(p); }
            else if (m.op==='setSignals') await p.setSignals(a.signals);
            else if (m.op==='getSignals') result=await p.getSignals();
            else throw new DOMException('Unsupported worker operation','NotSupportedError');
          }
        }
        if (!stopped) channel.port1.postMessage({id:m.id,ok:true,result},transfer);
      } catch(e) {
        if (m.op==='open' && transfer.length) {
          const p=byId.get(a.id); if (owned.delete(p)) await Promise.resolve(p.close()).catch(()=>{});
        }
        if (!stopped) channel.port1.postMessage({id:m.id,ok:false,name:e.name,message:e.message});
      }
    };
    worker.terminate = function(){ cleanup(); return nativeTerminate.call(worker); };
    worker.addEventListener('error',cleanup,{once:true});
    g.addEventListener('pagehide',cleanup,{once:true});
    try { worker.postMessage({port:channel.port2},[channel.port2]); }
    catch(e){ cleanup(); nativeTerminate.call(worker); throw e; }
    return worker;
  }
  RelayWorker.prototype=NativeWorker.prototype;
  Object.setPrototypeOf(RelayWorker,NativeWorker);
  g.Worker=RelayWorker;
})(globalThis);
