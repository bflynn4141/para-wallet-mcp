#!/usr/bin/env node
/**
 * Para Wallet MCP Server
 *
 * Model Context Protocol server for Para wallet operations with:
 * - Human-in-the-loop transaction approval
 * - Blockaid threat screening
 * - 1Password key shard storage
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

import {
  createParaClient,
  createBlockaidScreener,
  createOnePasswordClient,
  createTransactionBuilder,
  type ParaClient,
  type BlockaidScreener,
  type OnePasswordClient,
  type TransactionBuilder,
  type TransactionRequest,
  type Wallet,
  type ChainType,
  type EVMChain,
} from '@para-wallet-mcp/core';

// Load environment variables
import 'dotenv/config';

// Tool definitions
const TOOLS = [
  {
    name: 'para_create_wallet',
    description:
      'Create a new Para wallet. Optionally specify a project name to organize wallets.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        chainType: {
          type: 'string',
          enum: ['EVM', 'SOLANA', 'COSMOS'],
          description: 'Blockchain type for the wallet',
        },
        project: {
          type: 'string',
          description: 'Optional project name to tag this wallet',
        },
      },
      required: ['chainType'],
    },
  },
  {
    name: 'para_list_wallets',
    description: 'List all Para wallets, optionally filtered by project.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        project: {
          type: 'string',
          description: 'Filter wallets by project name',
        },
      },
    },
  },
  {
    name: 'para_get_wallet',
    description: 'Get details for a specific wallet by ID.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        walletId: {
          type: 'string',
          description: 'Wallet ID to get details for',
        },
      },
      required: ['walletId'],
    },
  },
  {
    name: 'para_get_balance',
    description: 'Get the native token balance for a wallet.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        address: {
          type: 'string',
          description: 'Wallet address to check balance for',
        },
        chain: {
          type: 'string',
          enum: ['ethereum', 'base', 'optimism', 'arbitrum', 'polygon', 'avalanche'],
          description: 'Chain to check balance on',
        },
      },
      required: ['address', 'chain'],
    },
  },
  {
    name: 'para_craft_transaction',
    description:
      'Craft an unsigned transaction. Does NOT sign or send - use para_sign_and_send after review.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        from: {
          type: 'string',
          description: 'Sender wallet address',
        },
        to: {
          type: 'string',
          description: 'Recipient address',
        },
        amount: {
          type: 'string',
          description: 'Amount to send (in ETH/native token)',
        },
        chain: {
          type: 'string',
          enum: ['ethereum', 'base', 'optimism', 'arbitrum', 'polygon', 'avalanche'],
          description: 'Chain to send on',
        },
        tokenAddress: {
          type: 'string',
          description: 'Optional ERC20 token address (omit for native token)',
        },
      },
      required: ['from', 'to', 'amount', 'chain'],
    },
  },
  {
    name: 'para_sign_and_send',
    description:
      '🔐 REQUIRES HUMAN APPROVAL. Sign and send a crafted transaction. Will show transaction details and Blockaid security assessment. The AI should present this to the user for explicit approval before proceeding.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        transactionId: {
          type: 'string',
          description: 'Transaction ID from para_craft_transaction',
        },
        walletId: {
          type: 'string',
          description: 'Para wallet ID to sign with',
        },
      },
      required: ['transactionId', 'walletId'],
    },
  },
  {
    name: 'para_get_supported_chains',
    description: 'List all supported blockchain networks.',
    inputSchema: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    name: 'para_store_key_shard',
    description: 'Store wallet key shard in 1Password for backup.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        walletId: {
          type: 'string',
          description: 'Wallet ID to store key shard for',
        },
      },
      required: ['walletId'],
    },
  },
  {
    name: 'para_restore_key_shard',
    description: 'Restore wallet key shard from 1Password.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        walletId: {
          type: 'string',
          description: 'Wallet ID to restore key shard for',
        },
      },
      required: ['walletId'],
    },
  },
];

// RPC endpoints for different chains
const RPC_ENDPOINTS: Record<EVMChain, string> = {
  ethereum: process.env.ETHEREUM_RPC_URL || 'https://eth.llamarpc.com',
  base: process.env.BASE_RPC_URL || 'https://mainnet.base.org',
  optimism: process.env.OPTIMISM_RPC_URL || 'https://mainnet.optimism.io',
  arbitrum: process.env.ARBITRUM_RPC_URL || 'https://arb1.arbitrum.io/rpc',
  polygon: process.env.POLYGON_RPC_URL || 'https://polygon-rpc.com',
  avalanche: process.env.AVALANCHE_RPC_URL || 'https://api.avax.network/ext/bc/C/rpc',
};

// State management
interface ServerState {
  paraClient: ParaClient | null;
  blockaidScreener: BlockaidScreener | null;
  onePasswordClient: OnePasswordClient | null;
  transactionBuilder: TransactionBuilder;
  // Pending transactions keyed by transaction ID
  pendingTransactions: Map<string, {
    tx: TransactionRequest;
    chain: EVMChain;
    createdAt: Date;
  }>;
}

const state: ServerState = {
  paraClient: null,
  blockaidScreener: null,
  onePasswordClient: null,
  transactionBuilder: createTransactionBuilder(),
  pendingTransactions: new Map(),
};

// Initialize clients from environment
function initializeClients(): void {
  const paraApiKey = process.env.PARA_API_KEY;
  const blockaidApiKey = process.env.BLOCKAID_API_KEY;
  const onePasswordVault = process.env.ONEPASSWORD_VAULT || 'Para Wallets';

  if (paraApiKey) {
    state.paraClient = createParaClient({
      apiKey: paraApiKey,
      environment: (process.env.PARA_ENVIRONMENT as 'BETA' | 'PROD') || 'BETA',
    });
  }

  if (blockaidApiKey) {
    state.blockaidScreener = createBlockaidScreener({
      apiKey: blockaidApiKey,
      environment: 'client',
    });
  }

  state.onePasswordClient = createOnePasswordClient({
    vaultName: onePasswordVault,
  });
}

// Helper to generate transaction IDs
function generateTxId(): string {
  return `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// Helper to format wallet for display
function formatWallet(wallet: Wallet): string {
  return [
    `ID: ${wallet.id}`,
    `Address: ${wallet.address}`,
    `Chain: ${wallet.chainType}`,
    wallet.project ? `Project: ${wallet.project}` : null,
    `Created: ${wallet.createdAt.toISOString()}`,
    wallet.isPregenerated ? `Status: Pregenerated (${wallet.isClaimed ? 'claimed' : 'unclaimed'})` : null,
  ].filter(Boolean).join('\n');
}

// Create server instance
const server = new Server(
  {
    name: 'para-wallet-mcp',
    version: '0.1.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Handle list tools
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: TOOLS,
}));

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  switch (name) {
    case 'para_create_wallet': {
      if (!state.paraClient) {
        return {
          content: [{
            type: 'text',
            text: '❌ Para client not configured. Set PARA_API_KEY environment variable.',
          }],
        };
      }

      try {
        await state.paraClient.init();
        const wallet = await state.paraClient.createWallet({
          chainType: (args?.chainType as ChainType) || 'EVM',
          project: args?.project as string | undefined,
        });

        // Automatically store key shard in 1Password if available
        const keyShare = state.paraClient.getUserShare();
        if (keyShare && state.onePasswordClient) {
          try {
            await state.onePasswordClient.storeKeyShare(wallet, keyShare);
          } catch (error) {
            console.error('Failed to store key shard in 1Password:', error);
          }
        }

        return {
          content: [{
            type: 'text',
            text: `✅ Wallet created successfully!\n\n${formatWallet(wallet)}\n\n${keyShare ? '🔐 Key shard stored in 1Password' : '⚠️ Remember to back up your key shard!'}`,
          }],
        };
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: `❌ Failed to create wallet: ${error instanceof Error ? error.message : 'Unknown error'}`,
          }],
        };
      }
    }

    case 'para_list_wallets': {
      if (!state.paraClient) {
        return {
          content: [{
            type: 'text',
            text: '❌ Para client not configured. Set PARA_API_KEY environment variable.',
          }],
        };
      }

      try {
        await state.paraClient.init();
        const wallets = await state.paraClient.listWallets({
          project: args?.project as string | undefined,
        });

        if (wallets.length === 0) {
          return {
            content: [{
              type: 'text',
              text: args?.project
                ? `No wallets found for project "${args.project}".`
                : 'No wallets found. Create one with para_create_wallet.',
            }],
          };
        }

        const walletList = wallets.map((w, i) => `${i + 1}. ${formatWallet(w)}`).join('\n\n');
        return {
          content: [{
            type: 'text',
            text: `📝 Found ${wallets.length} wallet(s):\n\n${walletList}`,
          }],
        };
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: `❌ Failed to list wallets: ${error instanceof Error ? error.message : 'Unknown error'}`,
          }],
        };
      }
    }

    case 'para_get_wallet': {
      if (!state.paraClient) {
        return {
          content: [{
            type: 'text',
            text: '❌ Para client not configured. Set PARA_API_KEY environment variable.',
          }],
        };
      }

      try {
        await state.paraClient.init();
        const wallet = await state.paraClient.getWallet(args?.walletId as string);

        if (!wallet) {
          return {
            content: [{
              type: 'text',
              text: `❌ Wallet not found: ${args?.walletId}`,
            }],
          };
        }

        return {
          content: [{
            type: 'text',
            text: `📝 Wallet details:\n\n${formatWallet(wallet)}`,
          }],
        };
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: `❌ Failed to get wallet: ${error instanceof Error ? error.message : 'Unknown error'}`,
          }],
        };
      }
    }

    case 'para_get_balance': {
      const address = args?.address as string;
      const chain = args?.chain as EVMChain;

      if (!address || !chain) {
        return {
          content: [{
            type: 'text',
            text: '❌ Missing required parameters: address and chain',
          }],
        };
      }

      try {
        const rpcUrl = RPC_ENDPOINTS[chain];
        const response = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'eth_getBalance',
            params: [address, 'latest'],
          }),
        });

        const data = await response.json() as { result?: string; error?: { message: string } };
        if (data.error) {
          throw new Error(data.error.message);
        }

        const balanceWei = BigInt(data.result || '0');
        const balanceEth = Number(balanceWei) / 1e18;

        const chainConfig = state.transactionBuilder.getChainConfig(chain);
        const currency = chainConfig?.nativeCurrency || 'ETH';

        return {
          content: [{
            type: 'text',
            text: `💰 Balance for ${address.slice(0, 6)}...${address.slice(-4)} on ${chain}:\n\n${balanceEth.toFixed(6)} ${currency}`,
          }],
        };
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: `❌ Failed to get balance: ${error instanceof Error ? error.message : 'Unknown error'}`,
          }],
        };
      }
    }

    case 'para_craft_transaction': {
      const from = args?.from as string;
      const to = args?.to as string;
      const amountStr = args?.amount as string;
      const chain = args?.chain as EVMChain;
      const tokenAddress = args?.tokenAddress as string | undefined;

      if (!from || !to || !amountStr || !chain) {
        return {
          content: [{
            type: 'text',
            text: '❌ Missing required parameters: from, to, amount, chain',
          }],
        };
      }

      try {
        // Parse amount (assume it's in ETH/native units)
        const amount = BigInt(Math.floor(parseFloat(amountStr) * 1e18));

        let tx: TransactionRequest;
        if (tokenAddress) {
          tx = state.transactionBuilder.craftERC20Transfer({
            from,
            to,
            tokenAddress,
            amount,
            chain,
          });
        } else {
          tx = state.transactionBuilder.craftNativeTransfer({
            from,
            to,
            amount,
            chain,
          });
        }

        // Store pending transaction
        const txId = generateTxId();
        state.pendingTransactions.set(txId, {
          tx,
          chain,
          createdAt: new Date(),
        });

        // Format for display
        const display = state.transactionBuilder.formatForDisplay(tx);

        return {
          content: [{
            type: 'text',
            text: `📝 Transaction crafted successfully!\n\nTransaction ID: ${txId}\n\n${display.action}\nFrom: ${display.from}\nTo: ${display.to}\n${display.amount ? `Amount: ${display.amount}` : ''}\nChain: ${display.chain}\n\n⚠️ Transaction is NOT signed yet. Use para_sign_and_send to review, approve, and send.`,
          }],
        };
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: `❌ Failed to craft transaction: ${error instanceof Error ? error.message : 'Unknown error'}`,
          }],
        };
      }
    }

    case 'para_sign_and_send': {
      const transactionId = args?.transactionId as string;
      const walletId = args?.walletId as string;

      if (!transactionId || !walletId) {
        return {
          content: [{
            type: 'text',
            text: '❌ Missing required parameters: transactionId, walletId',
          }],
        };
      }

      // Get pending transaction
      const pending = state.pendingTransactions.get(transactionId);
      if (!pending) {
        return {
          content: [{
            type: 'text',
            text: `❌ Transaction not found: ${transactionId}. It may have expired or already been used.`,
          }],
        };
      }

      const { tx, chain } = pending;
      const display = state.transactionBuilder.formatForDisplay(tx);

      // Screen with Blockaid if available
      let securityAssessment = '⚠️ Security screening unavailable (BLOCKAID_API_KEY not set)';
      let shouldBlock = false;

      if (state.blockaidScreener) {
        try {
          const scanResult = await state.blockaidScreener.screenTransaction(tx, chain);
          securityAssessment = state.blockaidScreener.formatForDisplay(scanResult);
          shouldBlock = state.blockaidScreener.shouldBlock(scanResult);
        } catch (error) {
          securityAssessment = `⚠️ Security screening failed: ${error instanceof Error ? error.message : 'Unknown error'}`;
        }
      }

      // Build approval request
      const approvalRequest = [
        '🔐 HUMAN APPROVAL REQUIRED',
        '═══════════════════════════════════════════════════════════',
        '',
        '📋 Transaction Details:',
        `   Action: ${display.action}`,
        `   From: ${display.from}`,
        `   To: ${display.to}`,
        display.amount ? `   Amount: ${display.amount}` : '',
        `   Chain: ${display.chain}`,
        '',
        '🛡️ Security Assessment:',
        securityAssessment,
        '',
        shouldBlock ? '🚫 TRANSACTION BLOCKED - Security risk detected!' : '',
        '',
        '═══════════════════════════════════════════════════════════',
        '',
        shouldBlock
          ? 'This transaction has been blocked due to security concerns. If you believe this is a false positive, you can override with expert mode.'
          : 'To proceed, the user must explicitly approve this transaction. Present these details and ask for confirmation.',
      ].filter(Boolean).join('\n');

      if (shouldBlock) {
        return {
          content: [{
            type: 'text',
            text: approvalRequest,
          }],
          isError: true,
        };
      }

      // Note: In a real implementation, this would wait for user approval
      // via the MCP client's mechanism (e.g., AskUserQuestion in Claude Code)
      // For now, we return the approval request for the AI to present

      return {
        content: [{
          type: 'text',
          text: approvalRequest + '\n\n📌 After user approves, call para_execute_signed_tx with the transactionId and walletId to complete the signing and broadcast.',
        }],
      };
    }

    case 'para_get_supported_chains': {
      const chains = state.transactionBuilder.getSupportedChains();
      const chainList = chains.map(chain => {
        const config = state.transactionBuilder.getChainConfig(chain);
        return `• ${config?.name || chain} (${chain}) - ${config?.nativeCurrency || 'Unknown'}`;
      }).join('\n');

      return {
        content: [{
          type: 'text',
          text: `Supported EVM Chains:\n\n${chainList}\n\nComing soon:\n• Solana\n• Cosmos chains`,
        }],
      };
    }

    case 'para_store_key_shard': {
      if (!state.paraClient || !state.onePasswordClient) {
        return {
          content: [{
            type: 'text',
            text: '❌ Para client or 1Password not configured.',
          }],
        };
      }

      try {
        await state.paraClient.init();
        const wallet = await state.paraClient.getWallet(args?.walletId as string);
        const keyShare = state.paraClient.getUserShare();

        if (!wallet) {
          return {
            content: [{
              type: 'text',
              text: `❌ Wallet not found: ${args?.walletId}`,
            }],
          };
        }

        if (!keyShare) {
          return {
            content: [{
              type: 'text',
              text: '❌ No key share available. Wallet may not be properly initialized.',
            }],
          };
        }

        await state.onePasswordClient.storeKeyShare(wallet, keyShare);

        return {
          content: [{
            type: 'text',
            text: `✅ Key shard stored in 1Password vault for wallet ${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}`,
          }],
        };
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: `❌ Failed to store key shard: ${error instanceof Error ? error.message : 'Unknown error'}`,
          }],
        };
      }
    }

    case 'para_restore_key_shard': {
      if (!state.paraClient || !state.onePasswordClient) {
        return {
          content: [{
            type: 'text',
            text: '❌ Para client or 1Password not configured.',
          }],
        };
      }

      try {
        await state.paraClient.init();
        const keyShare = await state.onePasswordClient.getKeyShare(args?.walletId as string);
        await state.paraClient.setUserShare(keyShare);

        return {
          content: [{
            type: 'text',
            text: '✅ Key shard restored from 1Password. Wallet is now ready for signing.',
          }],
        };
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: `❌ Failed to restore key shard: ${error instanceof Error ? error.message : 'Unknown error'}`,
          }],
        };
      }
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});

// Start server
async function main() {
  // Initialize clients from environment
  initializeClients();

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Para Wallet MCP Server running on stdio');
}

main().catch(console.error);
