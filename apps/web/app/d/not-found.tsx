export default function NotFound() {
  return (
    <main className="wrap" style={{ padding: "64px 24px" }}>
      <h1 style={{ fontSize: "2rem" }}>Dashboard not found</h1>
      <p className="muted">
        Check the link, or run <code>npx gotmar dashboard</code> in your project to print it again. If the site is in
        your account, <a href="/sites">sign in and open it from Your sites</a>.
      </p>
    </main>
  );
}
