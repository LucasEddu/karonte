import useEscape from '../ui/useEscape.js';
export default function ChoiceModal({ request, onChoose, onCancel }) {
  useEscape(Boolean(request), onCancel);
  if (!request) return null;
  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal-content modal-confirm" role="alertdialog" aria-modal="true" aria-labelledby="choice-modal-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="choice-modal-title">{request.title}</h2>
          <button type="button" className="close-btn" aria-label="Fechar" onClick={onCancel}>✕</button>
        </div>
        <p className="modal-subtitle">{request.message}</p>
        <div className="modal-actions" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
          {request.options.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="submit-btn"
              style={opt.danger ? { background: 'var(--danger)' } : undefined}
              onClick={() => onChoose(opt.id)}
            >
              {opt.label}
            </button>
          ))}
          <button type="button" className="btn-secondary" onClick={onCancel}>{request.cancelLabel || 'Cancelar'}</button>
        </div>
      </div>
    </div>
  );
}
