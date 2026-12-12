export default function LoadingView() {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', flexDirection: 'column', color: 'var(--ink)' }}>
      <div
        className="spinner"
        style={{
          border: '3px solid var(--line)',
          borderTopColor: 'var(--accent)',
          borderRadius: '50%',
          width: 40,
          height: 40,
          animation: 'spin 1s linear infinite',
        }}
      />
      <p style={{ marginTop: 15 }}>Conectando ao Karonte...</p>
      <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
