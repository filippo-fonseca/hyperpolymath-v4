/** A page counter, like every page used to have. This one counts something true. */
export function Odometer({ count }: { count: number }) {
  return (
    <div className="odometer">
      Tasks finished: <b className="sr">{count}</b>
      {String(count)
        .padStart(6, "0")
        .split("")
        .map((c, i) => (
          <span key={i} aria-hidden="true">
            {c}
          </span>
        ))}
    </div>
  );
}
