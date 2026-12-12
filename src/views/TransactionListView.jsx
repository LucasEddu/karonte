import { useMemo, useState } from 'react';
import Icon from '../components/ui/Icon';
import EmptyState from '../components/ui/EmptyState';
import RouteLink from '../components/ui/RouteLink';
import TransactionRow from '../components/TransactionRow';
import { getTransactionCategoryLabel } from '../utils/financeCalculations';

const toNumber = (v) => {
  const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.'));
  return Number.isNaN(n) ? null : n;
};
const TYPES = [['all', 'Todos'], ['expense', 'Despesas'], ['income', 'Receitas']];

export default function TransactionListView({
  transactions, creditCards, monthLabel, canAdd, canDelete, navigate, onOpen, onDelete, onAdd, onExportCSV,
}) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [limit, setLimit] = useState(20);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const lo = toNumber(min);
    const hi = toNumber(max);
    return [...transactions]
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .filter((t) => (type === 'all' || t.type === type)
        && (!q || `${t.description || ''} ${getTransactionCategoryLabel(t)}`.toLowerCase().includes(q))
        && (lo === null || Number(t.amount) >= lo)
        && (hi === null || Number(t.amount) <= hi));
  }, [transactions, query, type, min, max]);

  const hasFilters = Boolean(query || min || max || type !== 'all');
  const clear = () => { setQuery(''); setType('all'); setMin(''); setMax(''); };

  return (
    <>
      <div className="actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={onExportCSV} disabled={!transactions.length}>
          <Icon name="import" small /> Exportar CSV
        </button>
        {canAdd ? (
          <RouteLink to="/importar/extrato" navigate={navigate} className="btn btn-secondary btn-sm"><Icon name="import" small /> Importar</RouteLink>
        ) : null}
      </div>

      {transactions.length === 0 ? (
        <EmptyState title={`Nenhum lançamento em ${monthLabel}`} text={canAdd ? 'Registre o primeiro ou traga um extrato do banco.' : 'Ainda não há registros neste mês.'}>
          {canAdd ? <button type="button" className="btn btn-secondary" onClick={onAdd}>Registrar lançamento</button> : null}
        </EmptyState>
      ) : (
        <>
          <form className="filters" role="search" onSubmit={(e) => e.preventDefault()}>
            <label className="filters-search"><span>Buscar</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Descrição ou categoria" />
            </label>
            <label><span>Tipo</span>
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label><span>Valor mínimo</span><input type="text" inputMode="decimal" placeholder="0,00" value={min} onChange={(e) => setMin(e.target.value)} /></label>
            <label><span>Valor máximo</span><input type="text" inputMode="decimal" placeholder="0,00" value={max} onChange={(e) => setMax(e.target.value)} /></label>
            {hasFilters ? <button type="button" className="btn-link" onClick={clear}>Limpar filtros</button> : null}
          </form>

          <section className="panel" aria-label="Lançamentos do mês">
            {filtered.length === 0 ? (
              <p className="muted">Nenhum lançamento corresponde aos filtros.</p>
            ) : (
              <ul className="tx-list">
                {filtered.slice(0, limit).map((t) => (
                  <TransactionRow key={t.id} tx={t} onOpen={onOpen} cardName={t.cardId ? creditCards.find((c) => c.id === t.cardId)?.name : null}>
                    {canDelete ? (
                      <button type="button" className="ib" aria-label={`Excluir ${t.description}`} onClick={() => onDelete(t.id)}><Icon name="trash" small /></button>
                    ) : null}
                  </TransactionRow>
                ))}
              </ul>
            )}
          </section>
          {filtered.length > limit ? (
            <button type="button" className="btn-link" onClick={() => setLimit((n) => n + 20)}>Carregar mais ({filtered.length - limit} restantes)</button>
          ) : null}
        </>
      )}
    </>
  );
}
