// The fallback every route shows while its server components load (a tab tap on the phone used to
// show nothing until the whole page arrived). Kept to a few bars: no data, no client code.
export default function Loading() {
  return (
    <div className="pg-skel" role="status" aria-label="Cargando">
      <i className="pg-skel-bar" style={{ width: "38%" }} />
      <i className="pg-skel-bar" style={{ width: "100%" }} />
      <i className="pg-skel-bar" style={{ width: "100%" }} />
      <i className="pg-skel-bar" style={{ width: "72%" }} />
      <i className="pg-skel-bar" style={{ width: "100%" }} />
      <i className="pg-skel-bar" style={{ width: "56%" }} />
    </div>
  );
}
