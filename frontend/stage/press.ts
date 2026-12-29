/** Draws what gets pressed into the plate. Runs on the page, where the fonts are. */

/** Spacing for the usual Indian grouping. Only gaps are added, never characters. */
function groups(text: string) {
  const m = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/.exec(text);
  return m ? m.slice(1).filter(Boolean) : [text];
}

/** Red holds the ink, green the pressed height and blue the printed marks. */
export function press(text: string) {
  const w = 1248,
    h = 300;
  const sharp = new OffscreenCanvas(w, h);
  const c = sharp.getContext("2d")!;
  c.strokeStyle = c.fillStyle = "#fff";
  c.lineWidth = 9;
  c.beginPath();
  c.roundRect(20, 20, w - 40, h - 40, 26);
  c.stroke();
  c.font = "600 236px 'Barlow Semi Condensed'";
  c.textBaseline = "alphabetic";
  const parts = groups(text);
  const track = 7,
    gap = 34;
  const letters = parts.flatMap((part, i) =>
    [...part].map((char, k) => ({ char, lead: k ? track : i ? gap : 0 })),
  );
  const wide = letters.reduce(
    (n, l) => n + l.lead + c.measureText(l.char).width,
    0,
  );
  const room = w - 196;
  const squeeze = Math.min(1.12, room / Math.max(1, wide));
  c.save();
  c.translate(134 + (room - wide * squeeze) / 2, 234);
  c.scale(squeeze, 1);
  let x = 0;
  for (const l of letters) {
    x += l.lead;
    c.fillText(l.char, x, 0);
    x += c.measureText(l.char).width;
  }
  c.restore();

  const out = new OffscreenCanvas(w, h);
  const o = out.getContext("2d")!;
  o.fillStyle = "#000";
  o.fillRect(0, 0, w, h);
  const layer = (color: string, blur: number) => {
    const copy = new OffscreenCanvas(w, h);
    const k = copy.getContext("2d")!;
    if (blur) k.filter = `blur(${blur}px)`;
    k.drawImage(sharp, 0, 0);
    k.filter = "none";
    k.globalCompositeOperation = "source-in";
    k.fillStyle = color;
    k.fillRect(0, 0, w, h);
    o.globalCompositeOperation = "lighter";
    o.drawImage(copy, 0, 0);
  };
  layer("#f00", 0);
  layer("#0f0", 5);
  o.fillStyle = "#00f";
  o.beginPath();
  o.arc(72, 69, 27, 0, 7);
  o.fill();
  o.fillStyle = "#000080";
  o.font = "600 40px 'Barlow Semi Condensed'";
  o.textAlign = "center";
  o.fillText("IND", 74, 248);
  return out;
}
