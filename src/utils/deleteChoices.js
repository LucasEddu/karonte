import { getFollowingInstallments } from './installments.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * Describes the delete dialog for a transaction (one modal instead of chained confirms).
 * Option ids: 'only' | 'end' (occurrence + end series) | 'root' (root only, keep history)
 * | 'series' (root + generated) | 'following' (this + next installments).
 */
export const buildDeleteChoices = (tx, transactions = []) => {
  const name = tx?.description ? `"${tx.description}"` : 'este lançamento';
  const base = { title: 'Excluir lançamento', cancelLabel: 'Cancelar' };

  if (tx?.parentId) {
    return {
      ...base,
      message: `${name} é uma ocorrência de lançamento recorrente. Esta ação não pode ser desfeita.`,
      options: [
        { id: 'only', label: 'Excluir só esta ocorrência', danger: true },
        { id: 'end', label: 'Excluir e encerrar a série (não gerar mais meses)', danger: true },
      ],
    };
  }
  if (tx?.isRecurring) {
    const generated = transactions.filter((t) => t.parentId === tx.id).length;
    if (generated > 0) {
      return {
        ...base,
        message: `${name} repete todo mês e já tem ${plural(generated, 'ocorrência gerada', 'ocorrências geradas')}. Excluir encerra a série.`,
        options: [
          { id: 'root', label: `Excluir só a recorrência (manter ${plural(generated, 'ocorrência', 'ocorrências')})`, danger: true },
          { id: 'series', label: `Excluir a recorrência e ${plural(generated, 'ocorrência', 'ocorrências')}`, danger: true },
        ],
      };
    }
  }
  if (tx?.installmentGroupId) {
    const following = getFollowingInstallments(transactions, tx).length;
    if (following > 0) {
      return {
        ...base,
        message: `${name} é uma parcela de compra parcelada. Esta ação não pode ser desfeita.`,
        options: [
          { id: 'only', label: 'Excluir só esta parcela', danger: true },
          { id: 'following', label: `Excluir esta e ${plural(following, 'parcela seguinte', 'parcelas seguintes')}`, danger: true },
        ],
      };
    }
  }
  return {
    ...base,
    message: `Excluir ${name}? Esta ação não pode ser desfeita.`,
    options: [{ id: 'only', label: 'Excluir', danger: true }],
  };
};

/** Month before (year, month) -> { year, month } (month 1-12). */
export const previousMonth = (year, month) =>
  month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
