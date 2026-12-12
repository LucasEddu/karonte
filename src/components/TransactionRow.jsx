import { formatMoney } from '../utils/money';
import { getTransactionCategoryLabel } from '../utils/financeCalculations';

const day = (iso) => new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' }).replace('.', '');

// Whole row is the touch target; value carries sign and a spoken word, never color alone.
export default function TransactionRow({ tx, cardName, onOpen, children }) {
  const income = tx.type === 'income';
  const meta = [
    getTransactionCategoryLabel(tx),
    day(tx.date),
    tx.isInstallment && tx.installments > 1 ? `parcela ${tx.installmentNumber || 1} de ${tx.installments}` : null,
    tx.isRecurring ? 'recorrente' : null,
    cardName,
    tx.createdByName ? `por ${tx.createdByName}` : null,
  ].filter(Boolean).join(', ');

  return (
    <li className="tx-row">
      <button type="button" className="tx-main" onClick={() => onOpen(tx)}>
        <span className="tx-text"><b>{tx.description}</b><small>{meta}</small></span>
        <span className={`tx-value num ${income ? 'in' : 'out'}`}>
          <span className="sr-only">{income ? 'receita ' : 'despesa '}</span>
          {income ? '+' : '\u2212'}R$ {formatMoney(tx.amount)}
        </span>
      </button>
      {children}
    </li>
  );
}
