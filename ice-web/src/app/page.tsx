import { LoginForm } from "../components/LoginForm";
import { CosmeticPreview } from "../components/CosmeticPreview";
import "./styles.css";

const performanceModes = [
  {
    label: "ICE-1.8.9-Legacy",
    value: "LOD: Safe",
    detail: "Optifine isolated profile with conservative cosmetics."
  },
  {
    label: "ICE-1.21+",
    value: "LOD: Ultra",
    detail: "Modern Fabric stack with Sodium, Lithium and Starlight."
  }
];

const features = [
  "Centralized ICE Account identity",
  "Bulk cosmetic sync with Redis cache",
  "Signed client requests",
  "PvP-first rendering profiles"
];

export default function HomePage() {
  return (
    <main>
      <header className="site-header">
        <a className="brand" href="#top" aria-label="ICE Client home">
          <span className="brand-mark">ICE</span>
          <span>ICE CLIENT</span>
        </a>
        <nav className="nav-links" aria-label="Primary navigation">
          <a href="#features">Features</a>
          <a href="#performance">Performance</a>
          <a href="#account">Account</a>
        </nav>
        <a className="download-link" href="#download">
          Download
        </a>
      </header>

      <section className="hero" id="top">
        <div className="hero-visual" aria-hidden="true">
          <div className="moon" />
          <div className="ice-particles" />
          <div className="terrain terrain-left" />
          <div className="terrain terrain-right" />
        </div>
        <div className="hero-content">
          <p className="eyebrow">PvP performance client</p>
          <h1>ICE Client</h1>
          <p className="hero-copy">
            A fast Minecraft client with secure identity, synced cosmetics and
            separated Legacy and Modern render profiles.
          </p>
          <div className="hero-actions">
            <a className="primary-action" href="#download">
              Download
            </a>
            <a className="secondary-action" href="#account">
              ICE Account
            </a>
          </div>
        </div>
      </section>

      <section className="content-band" id="features">
        <div className="section-heading">
          <p className="eyebrow">Built for ICE</p>
          <h2>Fast where players feel it.</h2>
        </div>
        <div className="feature-grid">
          {features.map((feature) => (
            <article className="feature-card" key={feature}>
              <span className="feature-dot" />
              <h3>{feature}</h3>
              <p>
                Designed around low latency, clear account ownership and safe
                fallbacks when a client profile cannot render advanced assets.
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="content-band split-band" id="performance">
        <div className="section-heading">
          <p className="eyebrow">Transparency</p>
          <h2>One product, two render promises.</h2>
          <p>
            ICE tells players exactly which visual profile they are buying for.
            Legacy gets safety first; modern Fabric gets the full fidelity path.
          </p>
        </div>
        <div className="mode-list">
          {performanceModes.map((mode) => (
            <article className="mode-row" key={mode.label}>
              <div>
                <h3>{mode.label}</h3>
                <p>{mode.detail}</p>
              </div>
              <strong>{mode.value}</strong>
            </article>
          ))}
        </div>
      </section>

      <section className="content-band preview-band">
        <div className="section-heading">
          <p className="eyebrow">Cosmetic preview</p>
          <h2>One asset contract, honest visual profiles.</h2>
          <p>
            Web previews use the `ice.cosmetic.v1` contract and clearly expose
            whether the cosmetic is shown as Legacy Safe or Modern Ultra.
          </p>
        </div>
        <CosmeticPreview
          assetKey="wing.frost_prototype"
          displayName="Frost Prototype Wings"
          lod="Safe"
        />
      </section>

      <section className="account-band" id="account">
        <div>
          <p className="eyebrow">Secure sign in</p>
          <h2>ICE Account</h2>
          <p>
            Login issues JWT identity and, for launcher clients, an ephemeral ICE
            session for signed requests.
          </p>
        </div>
        <LoginForm />
      </section>

      <section className="download-band" id="download">
        <p className="eyebrow">Closed beta route</p>
        <h2>Launcher integration comes next.</h2>
        <p>
          Backend identity is being hardened before Fabric networking is allowed
          to ship. The public download CTA stays presentation-only for now.
        </p>
        <a className="primary-action" href="#account">
          Prepare ICE Account
        </a>
      </section>
    </main>
  );
}
