import { useState } from 'react';
import Layer from './ui/Layer';

export default function TransactionDrawer({
  open,
  onClose,
  onSubmit,
  isEdit = false,
  transactionDate = '',
  setTransactionDate,
  description,
  setDescription,
  amount,
  handleAmountChange,
  type,
  setType,
  category,
  setCategory,
  isRecurring,
  setIsRecurring,
  isInstallment,
  setIsInstallment,
  installmentTotal,
  setInstallmentTotal,
  installmentCurrent,
  setInstallmentCurrent,
  paymentMethod,
  setPaymentMethod,
  selectedCardId,
  setSelectedCardId,
  expenseCategories,
  incomeCategories,
  creditCards,
  readOnly = false,
  saving = false,
  error = '',
  onDelete,
}) {
  // Snapshot of the form when it opened, to know whether there is something to discard.
  const snapshot = JSON.stringify([transactionDate, description, amount, type, category, paymentMethod, selectedCardId, isRecurring, isInstallment]);
  const [initial] = useState(snapshot);
  if (!open) return null;
  const dirty = !readOnly && snapshot !== initial;
  const title = readOnly ? 'Detalhes do lançamento' : isEdit ? 'Editar lançamento' : 'Novo lançamento';

  const totalInstallments = parseInt(installmentTotal, 10) || 2;
  const installmentOptions = Array.from({ length: 23 }, (_, i) => i + 2);
  const currentInstallmentOptions = Array.from({ length: totalInstallments }, (_, i) => i + 1);

  const resetInstallmentFields = () => {
    setIsInstallment(false);
    setInstallmentTotal('2');
    setInstallmentCurrent('1');
  };

  const handleTypeChange = (value) => {
    setType(value);
    setCategory('');
    setIsRecurring(false);
    resetInstallmentFields();
  };

  const handleInstallmentToggle = (checked) => {
    setIsInstallment(checked);
    if (checked) {
      setIsRecurring(false);
      if (!installmentTotal || parseInt(installmentTotal, 10) < 2) setInstallmentTotal('2');
      if (!installmentCurrent || parseInt(installmentCurrent, 10) < 1) setInstallmentCurrent('1');
    } else {
      setInstallmentTotal('2');
      setInstallmentCurrent('1');
    }
  };

  const handleInstallmentTotalChange = (value) => {
    setInstallmentTotal(value);
    const total = parseInt(value, 10) || 2;
    const current = parseInt(installmentCurrent, 10) || 1;
    if (current > total) setInstallmentCurrent(String(total));
  };

  return (
    <Layer variant="modal" title={title} onClose={onClose} dirty={dirty}>
        <div>
          <form onSubmit={onSubmit} className="transaction-drawer-form">
            <fieldset className="plain" disabled={readOnly}>
            <div className="form-group">
              <label htmlFor="tx-f1">Data</label>
              <input id="tx-f1"
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="tx-f2">Descrição</label>
              <input id="tx-f2" type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex: Conta de Luz" required />
            </div>

            <div className="form-group">
              <label htmlFor="tx-f3">{isInstallment && type === 'expense' ? 'Valor da parcela (R$)' : 'Valor (R$)'}</label>
              <input id="tx-f3" type="text" value={amount} onChange={handleAmountChange} inputMode="decimal" autoComplete="off" placeholder="0,00" required />
              {isInstallment && type === 'expense' && amount && (
                <span className="installment-hint">
                  Total da compra: R$ {(() => {
                    const parcel = parseFloat(String(amount).replace(/\./g, '').replace(',', '.'));
                    const total = parseInt(installmentTotal, 10) || 0;
                    if (Number.isNaN(parcel) || total < 2) return '—';
                    return (parcel * total).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                  })()}
                </span>
              )}
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="tx-f4">Tipo</label>
                <select id="tx-f4" value={type} onChange={(e) => handleTypeChange(e.target.value)}>
                  <option value="expense">Despesa</option>
                  <option value="income">Receita</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="tx-f5">Categoria</label>
                <select id="tx-f5" value={category} onChange={(e) => setCategory(e.target.value)} required>
                  <option value="" disabled>Selecione</option>
                  {(type === 'expense' ? expenseCategories : incomeCategories).map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            </div>

            {type === 'expense' && (
              <>
                <div className="form-group">
                  <label htmlFor="tx-f6">Forma de Pagamento</label>
                  <select id="tx-f6" value={paymentMethod} onChange={(e) => { setPaymentMethod(e.target.value); if (e.target.value !== 'card') setSelectedCardId(''); }}>
                    <option value="avulsa">À vista</option>
                    <option value="card">Cartão de Crédito</option>
                  </select>
                </div>

                {paymentMethod === 'card' && (
                  <div className="form-group">
                    <label htmlFor="tx-f7">Escolher Cartão</label>
                    <select id="tx-f7" value={selectedCardId} onChange={(e) => setSelectedCardId(e.target.value)} required>
                      <option value="" disabled>Selecione o cartão</option>
                      {creditCards.length === 0 ? (
                        <option value="" disabled>Cadastre cartões em Planejar, Cartões</option>
                      ) : (
                        creditCards.map(card => (
                          <option key={card.id} value={card.id}>{card.name}</option>
                        ))
                      )}
                    </select>
                  </div>
                )}

                <div className="recurring-row">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={isInstallment}
                      onChange={e => handleInstallmentToggle(e.target.checked)}
                    />
                    <span>Compra parcelada</span>
                  </label>
                </div>

                {isInstallment && (
                  <>
                    <div className="form-row-2">
                      <div className="form-group">
                        <label htmlFor="tx-f8">Total de parcelas</label>
                        <select id="tx-f8" value={installmentTotal} onChange={e => handleInstallmentTotalChange(e.target.value)}>
                          {installmentOptions.map(n => (
                            <option key={n} value={String(n)}>{n}x</option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group">
                        <label htmlFor="tx-f9">Parcela atual</label>
                        <select id="tx-f9" value={installmentCurrent} onChange={e => setInstallmentCurrent(e.target.value)}>
                          {currentInstallmentOptions.map(n => (
                            <option key={n} value={String(n)}>{n}ª parcela</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <p className="installment-hint installment-hint--block">
                      Informe o valor de <strong>uma parcela</strong>. Este lançamento registra a parcela {installmentCurrent} de {installmentTotal}.
                    </p>
                  </>
                )}

                <div className="recurring-row">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={isRecurring}
                      disabled={isInstallment}
                      onChange={e => setIsRecurring(e.target.checked)}
                    />
                    <span>Repetir mensalmente</span>
                  </label>
                </div>
              </>
            )}

            {type === 'income' && (
              <div className="recurring-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={isRecurring}
                    onChange={e => setIsRecurring(e.target.checked)}
                  />
                  <span>Repetir mensalmente</span>
                </label>
              </div>
            )}

            </fieldset>
            {error ? <p className="field-error" role="alert">{error}</p> : null}
            {readOnly ? null : (
              <button type="submit" className="btn btn-primary transaction-drawer-submit" disabled={saving} aria-busy={saving}>
                {saving ? 'Salvando…' : isEdit ? 'Salvar alterações' : 'Registrar lançamento'}
              </button>
            )}
            {isEdit && onDelete ? (
              <button type="button" className="btn-link danger" onClick={onDelete}>Excluir lançamento</button>
            ) : null}
          </form>
        </div>
    </Layer>
  );
}
