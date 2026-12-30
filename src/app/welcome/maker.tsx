import { AUTHOR } from "@/lib/links";

/** Who made this, with a 64 pixel portrait. */
export function Maker() {
  return (
    <section className="maker">
      {/* eslint-disable-next-line @next/next/no-img-element -- half a kilobyte, and it must stay blocky */}
      <img className="in" src="/filippo.png" width={132} height={132} alt="Pixel portrait of Filippo: brown hair, round glasses, navy hoodie" />
      <div>
        <h2>Who made this</h2>
        <p>
          Hi, I&apos;m Filippo Fonseca. I study mechanical and electrical engineering at Yale, and I wanted one calm place for everything I&apos;m doing. This is the fourth time I&apos;ve built it.
        </p>
        <p>
          <a href={AUTHOR.github}>GitHub</a> | <a href={AUTHOR.linkedin}>LinkedIn</a>
        </p>
      </div>
    </section>
  );
}
