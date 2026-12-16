// A grey block that stands in for text while data loads. It holds a non-breaking space, so it takes the
// height of a real line of text in its place, and its width is set to look like the real value.
export const Sk = ({ w }: { w: number | string }) => (
  <span className="sk" style={{ width: w }} aria-hidden="true">{"\u00a0"}</span>
);

// A whole page while it loads: a title, an intro line and a panel of lines. Used where a page has no
// layout of its own to show yet (a detail page waiting for its record).
export function PageSkeleton() {
  return (
    <div aria-busy="true">
      <div role="status" className="sr-only">Loading</div>
      <h1><Sk w={260} /></h1>
      <p className="sub"><Sk w={420} /></p>
      <div className="panel" aria-hidden="true">
        <div className="body">
          {[88, 64, 76, 52].map((w, i) => (
            <div key={i} style={{ padding: "8px 0" }}><Sk w={`${w}%`} /></div>
          ))}
        </div>
      </div>
    </div>
  );
}
