// A real <a href="#/..."> that keeps history rules (and the month) under the router's control.
export default function RouteLink({ to, navigate, children, ...rest }) {
  return (
    <a
      href={`#${to}`}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
