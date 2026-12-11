# Testes das regras do Firestore

Ficam fora do `npm test`. Rodam contra o emulador local, com o projeto fictício `demo-karonte`
(nunca encostam no Firebase de produção).

## Pré-requisitos (ainda não instalados)

- Java 21 ou superior no PATH (versões atuais do `firebase-tools` exigem; Java 8 não serve).
- `firebase-tools` (CLI, pode ser global).
- `@firebase/rules-unit-testing` (devDependency, versão compatível com `firebase` 12: 5.x).

Instalar fora do Google Drive (pasta em `C:`) para não corromper o `node_modules`.

## Rodar

```bash
npm run test:rules
```
