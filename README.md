# Para Wallet MCP

> Non-custodial wallets for AI agents with human-in-the-loop transaction approval.

**Status:** 🚧 Under Development

## What is this?

Para Wallet MCP is an open-source MCP (Model Context Protocol) server + CLI that makes it easy to:

- **Spin up a wallet for every side project** - No more managing multiple private keys
- **Use wallets inside Claude Code** (or any MCP-compatible agent)
- **Never auto-sign transactions** - Human approval required for every transaction
- **Screen transactions for threats** - Blockaid integration detects malicious contracts

## Security Stack

```
┌───────────────────────────────────────────────────────────┐
│                   PARA MCP SECURITY STACK                  │
├───────────────────────────────────────────────────────────┤
│                                                            │
│  Layer 4: Human-in-the-Loop (AskUserQuestion)             │
│           └─ Explicit approval for every transaction       │
│                                                            │
│  Layer 3: Blockaid Threat Detection                        │
│           └─ Proactive screening before you even see tx    │
│                                                            │
│  Layer 2: 1Password Key Shard Storage                      │
│           └─ Biometric unlock, no plaintext keys           │
│                                                            │
│  Layer 1: Para MPC (Distributed Key Generation)            │
│           └─ No single private key ever exists             │
│                                                            │
└───────────────────────────────────────────────────────────┘
```

## Packages

| Package | Description |
|---------|-------------|
| `@para-wallet-mcp/core` | Core library - Para SDK, 1Password, Blockaid integrations |
| `@para-wallet-mcp/server` | MCP server with wallet management and signing tools |
| `para-cli` | Standalone CLI for wallet operations outside of AI agents |

## Quick Start

### Installation

```bash
# Install the MCP server
npm install -g @para-wallet-mcp/server

# Or install the standalone CLI
npm install -g para-cli
```

### Claude Code Integration

Add to your Claude Code MCP settings:

```json
{
  "mcpServers": {
    "para-wallet": {
      "command": "npx",
      "args": ["@para-wallet-mcp/server"]
    }
  }
}
```

### Environment Setup

```bash
# Copy the example env file
cp .env.example .env

# Add your API keys
PARA_API_KEY=your_para_api_key
BLOCKAID_API_KEY=your_blockaid_api_key
```

## MCP Tools

| Tool | Description |
|------|-------------|
| `para_create_wallet` | Create a new wallet (optionally per-project) |
| `para_list_wallets` | List all wallets with project tags |
| `para_get_balance` | Get native token balance |
| `para_craft_transaction` | Craft unsigned transaction |
| `para_sign_and_send` | Sign and send (requires human approval) |

## Why Para?

- **Non-custodial MPC** - No single private key ever exists
- **Universal portability** - Use wallets across any Para-integrated app
- **Multi-chain** - EVM, Solana, and Cosmos support
- **SOC 2 Type II certified** - Enterprise-grade security

## Differentiation

| Feature | Para MCP | Coinbase MCP | dcSpark |
|---------|----------|--------------|---------|
| Key Management | MPC (distributed) | CDP (semi-custodial) | Raw private key |
| Human Approval | ✅ AskUserQuestion | ❌ Autonomous | ❌ Autonomous |
| Threat Screening | ✅ Blockaid | ❌ None | ❌ None |
| Key Storage | 1Password | Coinbase | Env vars |
| Multi-chain | EVM, Sol, Cosmos | EVM, Sol | EVM only |

## Development

```bash
# Clone the repo
git clone https://github.com/bflynn4141/para-wallet-mcp.git
cd para-wallet-mcp

# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run tests
pnpm test
```

## License

MIT

## Contributing

Contributions welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting PRs.

---

Built with [Para](https://getpara.com) | [Blockaid](https://blockaid.io) | [MCP](https://modelcontextprotocol.io)
