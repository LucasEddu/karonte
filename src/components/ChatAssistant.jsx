import { useEffect, useRef } from 'react';
import Layer from './ui/Layer';
import Icon from './ui/Icon';
import { formatMoney } from '../utils/money';

export default function ChatAssistant({
  onClose,
  chatMessages,
  chatInput,
  setChatInput,
  pendingActions,
  handleChatSubmit,
  handleChatConfirm,
  handleChatCancel,
  chatSuggestionClick,
}) {
  const messagesRef = useRef(null);
  const lastMsg = chatMessages[chatMessages.length - 1];

  // Keep the newest message (and its Confirm/Cancel buttons) visible above the input.
  useEffect(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chatMessages, pendingActions]);
  const showActionCard = (msg) =>
    msg.sender === 'bot'
    && pendingActions.length > 0
    && lastMsg?.id === msg.id
    && (msg.text.includes('Deseja registrar')
      || msg.text.includes('Vamos para o próximo')
      || msg.text.includes('Entendi a correção'));

  return (
    <Layer variant="side" title="Assistente" onClose={onClose} dirty={chatInput.trim().length > 0}>
      <div className="assistant">
        <div className="chat-messages" ref={messagesRef} aria-live="polite">
          {chatMessages.map((msg) => (
            <div key={msg.id} style={{ display: 'flex', flexDirection: 'column' }}>
              <div className={`chat-bubble ${msg.sender}`}>
                {msg.text}
              </div>

              {showActionCard(msg) ? (
                <div className="chat-action-card">
                  <div className="action-title">Resumo Extraído</div>
                  <div className="action-detail">
                    <span>Tipo:</span>
                    <span
                      className="action-val"
                      style={{ color: pendingActions[0].type === 'expense' ? 'var(--danger)' : 'var(--success)' }}
                    >
                      {pendingActions[0].type === 'income' ? 'Receita' : 'Despesa'}
                    </span>
                  </div>
                  <div className="action-detail">
                    <span>Valor:</span>
                    <span className="action-val">R$ {formatMoney(pendingActions[0].amount)}</span>
                  </div>
                  <div className="action-detail">
                    <span>Info:</span>
                    <span className="action-val">{pendingActions[0].description}</span>
                  </div>
                  <div className="action-detail">
                    <span>Categoria:</span>
                    <span className="action-val">{pendingActions[0].category}</span>
                  </div>
                  <div className="action-buttons">
                    <button type="button" className="btn-confirm" onClick={handleChatConfirm}>Confirmar</button>
                    <button type="button" className="btn-cancel" onClick={handleChatCancel}>Cancelar</button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <div className="chat-input-area">
          <div className="chat-suggestions">
            <button type="button" className="suggestion-chip" onClick={() => chatSuggestionClick('50 ifood')}>50 ifood</button>
            <button type="button" className="suggestion-chip" onClick={() => chatSuggestionClick('90 uber')}>90 uber</button>
            <button type="button" className="suggestion-chip" onClick={() => chatSuggestionClick('Qual meu saldo?')}>Qual meu saldo?</button>
          </div>
          <form onSubmit={handleChatSubmit} className="chat-form">
            <input
              type="text"
              className="chat-input"
              aria-label="Mensagem para o assistente"
              placeholder={pendingActions.length > 0 ? 'Sim ou Não...' : 'Ex: 120 da academia'}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button type="submit" className="chat-send-btn" aria-label="Enviar" disabled={!chatInput.trim()}>
              <Icon name="send" small />
            </button>
          </form>
        </div>
      </div>
    </Layer>
  );
}
