import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { createHarness, tick } from "./harness.mjs";

const script = fs.readFileSync(new URL("../app/src/main/assets/bridge/worker-serial.js", import.meta.url), "utf8");

function setup(frame = false) {
    const h = createHarness();
    const g = h.sandbox;
    class NativeWorker extends EventTarget {
        constructor(url) { super(); this.url = String(url); }
        postMessage({port}) { this.channel = port; }
        terminate() { this.stopped = true; }
    }
    Object.assign(g, {
        Worker: NativeWorker, MessageChannel, URL, document: {baseURI:"https://example.org/"},
        location: new URL("https://example.org/"), addEventListener() {}, removeEventListener() {},
    });
    vm.runInNewContext(frame ? "globalThis.top = {}" : "globalThis.top = globalThis", g);
    vm.runInNewContext(script, g);
    return {h, g, NativeWorker};
}

test("subframes, blob workers and other origins retain the native Worker", () => {
    const frame = setup(true);
    assert.equal(frame.g.Worker, frame.NativeWorker);
    const {g} = setup();
    for (const url of ["https://other.example/run.js", "blob:https://example.org/abc", "data:,0"]) {
        assert.equal(new g.Worker(url).url, url);
    }
});

test("worker can only use existing grants, and termination closes its port", {timeout:4000}, async t => {
    const {h,g} = setup();
    let granted = true;
    h.on("serial.getPorts", () => ({ports:granted ? [{handle:"serial_1",usbVendorId:1659,usbProductId:8963}] : []}))
        .on("serial.open", () => ({})).on("serial.close", () => ({}));
    const worker = new g.Worker("/test.js");
    assert.match(worker.url, /^blob:/);
    t.after(() => { worker.terminate(); worker.channel.close(); });
    let seq = 0;
    const call = (op, args = {}) => new Promise(resolve => {
        worker.channel.onmessage = e => resolve(e.data);
        worker.channel.postMessage({id:++seq, op, args});
    });
    assert.equal((await call("open", {id:1})).name, "NotAllowedError");
    const id = (await call("getPorts")).result[0].id;
    granted = false;
    assert.equal((await call("open", {id})).name, "NotAllowedError");
    assert.equal(h.callsFor("serial.open").length, 0);
    granted = true;
    const opened = await call("open", {id,options:{baudRate:9600}});
    assert.equal(opened.ok, true);
    assert.equal(h.callsFor("serial.requestPort").length, 0);
    h.emit({event:"serial.data",handle:"serial_1",data:btoa("A")});
    const reader = opened.result.readable.getReader();
    assert.deepEqual([...(await reader.read()).value], [65]);
    await opened.result.writable.close();
    worker.terminate();
    await tick();
    assert.equal(h.callsFor("serial.close").length, 1);
    assert.equal((await reader.read()).done, true);
});
