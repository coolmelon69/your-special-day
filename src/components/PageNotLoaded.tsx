/** In place of a page whose code never arrived. See lazyPage. */
const PageNotLoaded = ({ onRetry }: { onRetry: () => void }) => (
  <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 text-center">
    <h1 className="font-serif text-3xl font-semibold text-foreground">This page didn't load.</h1>
    <p className="mt-3 max-w-sm text-muted-foreground">Check your signal, then try again.</p>
    <button
      type="button"
      onClick={onRetry}
      className="mt-6 min-h-11 rounded-[10px] bg-primary px-6 text-sm font-medium text-primary-foreground transition hover:brightness-95"
    >
      Try again
    </button>
  </main>
);

export default PageNotLoaded;
