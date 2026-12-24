// What of a WebGL 2 context this needs.
type Fences = {
  SYNC_STATUS: number; SIGNALED: number; SYNC_GPU_COMMANDS_COMPLETE: number;
  fenceSync(condition: number, flags: number): unknown; getSyncParameter(fence: unknown, what: number): unknown;
  deleteSync(fence: unknown): void; flush(): void;
};

// Without a GPU a picture can take longer than the time to the next one, all the more with a second window beside it. The
// browser would do nothing but draw then, and a tap would wait for seconds. So there are two a second at most, and it rests
// after each, half as long again as that took, but no longer than a second and a half. `ready` is asked all the while, to see
// when a picture is done.
export function pacer(gl: Fences) {
  let fence: unknown = null, from = -Infinity, rested = 0;
  return {
    ready(now: number) {
      if (fence) {
        const took = now - from;
        // After so long it was lost with its context, or the page was hidden meanwhile: no rest for that.
        const over = took > 4000;
        if (!over && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
        gl.deleteSync(fence);
        fence = null;
        rested = over ? now : now + Math.min(1500, 1.5 * took);
      }
      return now >= rested && now - from >= 480;
    },
    drawn(since: number) {
      from = since;
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
  };
}
