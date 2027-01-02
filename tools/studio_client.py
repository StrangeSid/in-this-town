#!/usr/bin/env python3
"""Persistent Roblox Studio MCP client (stdio JSON-RPC to StudioMCP binary).

One process owns the connection. Studio registers ~2s after proxy starts,
so wait_studio() polls list_roblox_studios until a studio appears.
"""
import json, subprocess, time

BIN = "/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP"

class StudioMCP:
    def __init__(self):
        self.p = subprocess.Popen([BIN], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1)
        self._id = 0
        r = self.rpc("initialize", {"protocolVersion": "2025-03-26", "capabilities": {}, "clientInfo": {"name": "robux", "version": "1"}})
        self.server = r["result"]["serverInfo"]
        self.p.stdin.write(json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"}) + "\n")
        self.p.stdin.flush()

    def rpc(self, method, params=None):
        self._id += 1
        obj = {"jsonrpc": "2.0", "id": self._id, "method": method}
        if params is not None:
            obj["params"] = params
        self.p.stdin.write(json.dumps(obj) + "\n"); self.p.stdin.flush()
        line = self.p.stdout.readline()
        if not line:
            raise RuntimeError(f"StudioMCP EOF on {method}")
        return json.loads(line)

    def call(self, name, arguments=None):
        r = self.rpc("tools/call", {"name": name, "arguments": arguments or {}})
        res = r.get("result", {})
        texts = [c.get("text", "") for c in res.get("content", []) if c.get("type") == "text"]
        out = "\n".join(texts) if texts else json.dumps(res)
        if res.get("isError"):
            raise RuntimeError(f"{name} failed: {out[:2000]}")
        return out

    def call_raw(self, name, arguments=None):
        """Like call() but returns the full result dict (for image content)."""
        r = self.rpc("tools/call", {"name": name, "arguments": arguments or {}})
        res = r.get("result", {})
        if res.get("isError"):
            texts = [c.get("text", "") for c in res.get("content", []) if c.get("type") == "text"]
            raise RuntimeError(f"{name} failed: {' '.join(texts)[:2000]}")
        return res

    def studios(self):
        return json.loads(self.call("list_roblox_studios")).get("studios", [])

    def wait_studio(self, timeout=30):
        t0 = time.time()
        while time.time() - t0 < timeout:
            s = self.studios()
            if s:
                return s[0]
            time.sleep(2)
        raise RuntimeError("no Studio registered within timeout (is Studio open + MCP enabled?)")

    def close(self):
        try: self.p.terminate()
        except Exception: pass

    def __enter__(self): return self
    def __exit__(self, *a): self.close()

if __name__ == "__main__":
    with StudioMCP() as c:
        print(c.server)
        print(c.wait_studio())
