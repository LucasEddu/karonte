// Category manager, moved out of the transaction form.
export default function CategoriesView({
  customCategories, onRemove, newCatName, setNewCatName, newCatType, setNewCatType,
  newCatClassification, setNewCatClassification, onAdd, saving,
}) {
  const list = (title, items) => (
    <section className="panel">
      <h2>{title}</h2>
      {items.length === 0 ? <p className="muted">Nenhuma categoria personalizada.</p> : (
        <ul className="tx-list">
          {items.map((cat) => {
            const label = typeof cat === 'string' ? cat : cat.name;
            return (
              <li key={label} className="tx-row">
                <span className="tx-text">{label}</span>
                <button type="button" className="btn-link" onClick={() => onRemove(label)}>Remover<span className="sr-only"> {label}</span></button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  return (
    <div className="stack narrow">
      {list('Despesas', customCategories.expense)}
      {list('Receitas', customCategories.income)}
      <form className="panel form" onSubmit={(e) => { e.preventDefault(); onAdd(); }}>
        <h2>Nova categoria</h2>
        <label><span>Nome</span><input type="text" value={newCatName} onChange={(e) => setNewCatName(e.target.value)} /></label>
        <label><span>Tipo</span>
          <select value={newCatType} onChange={(e) => setNewCatType(e.target.value)}>
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
          </select>
        </label>
        {newCatType === 'expense' ? (
          <label><span>Classificação (50-30-20)</span>
            <select value={newCatClassification} onChange={(e) => setNewCatClassification(e.target.value)}>
              <option value="needs">Necessidades (50%)</option>
              <option value="wants">Desejos (30%)</option>
              <option value="savings">Poupança e investimento (20%)</option>
            </select>
          </label>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled={saving || !newCatName.trim()}>{saving ? 'Salvando…' : 'Adicionar categoria'}</button>
      </form>
    </div>
  );
}
