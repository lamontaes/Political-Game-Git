/* global URLSearchParams */
// Go vote is the only start. A saved step belongs to this visit and worker.
// The existing ballot still owns all marking, casting and leaving.
export function pollCheckIn({
  visitId,
  post,
  buttons,
  say,
  clear,
  paper,
  leave,
  labels,
}) {
  let busy = false;
  const once = (fn) => async () => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } finally {
      busy = false;
    }
  };
  const send = async (turn, action) => {
    const query = new URLSearchParams({
      id: visitId,
      step: String(turn?.step ?? "arrive"),
      action: String(action),
      ...(turn ? { workerId: turn.workerId } : {}),
    });
    const { checkIn } = await post("/api/polling-place/check-in?" + query);
    if (!checkIn) return paper();
    show(checkIn);
  };
  function show(turn) {
    clear();
    say([{ text: turn.name }, ...turn.lines]);
    const reply = (action) => once(() => send(turn, action));
    buttons(
      ...(turn.paper
        ? [[labels.go, once(paper)]]
        : [
            ...turn.picks.map((p) => [p.text, reply(p.at)]),
            ...(turn.silence ? [[labels.silent, reply("silent")]] : []),
            [labels.leave, once(leave)],
          ]),
    );
  }
  return { start: once(() => send(null, "go")), show };
}
