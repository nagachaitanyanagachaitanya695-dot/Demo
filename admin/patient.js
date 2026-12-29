// Tries again after a busy answer, waiting longer each time and never at the same moment as everyone else.
const BUSY = new Set([502, 503, 504]);
export async function patient(send, tries = 4, base = 300) {
  for (let i = 0; ; i++) {
    let res, lost;
    try { res = await send(); } catch (e) { lost = e; }
    if (res && (!BUSY.has(res.status) || i + 1 >= tries)) return { status: res.status, data: await res.json().catch(() => ({ error: 'Something went wrong. Try again.' })) };
    if (i + 1 >= tries) throw lost;
    await new Promise((r) => setTimeout(r, base * 2 ** i * (0.5 + Math.random() / 2)));
  }
}
