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
        chain: {
          type: 'string',
          enum: ['ethereum', 'base', 'optimism', 'arbitrum', 'polygon'],
          description: 'Specific chain for EVM wallets',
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
    name: 'para_get_balance',
    description: 'Get the native token balance for a wallet.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        walletId: {
          type: 'string',
          description: 'Wallet ID to check balance for',
        },
        chain: {
          type: 'string',
          enum: ['ethereum', 'base', 'optimism', 'arbitrum', 'polygon'],
          description: 'Chain to check balance on',
        },
      },
      required: ['walletId', 'chain'],
    },
  },
  {
    name: 'para_craft_transaction',
    description:
      'Craft an unsigned transaction. Does NOT sign or send - use para_sign_and_send after review.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        walletId: {
          type: 'string',
          description: 'Wallet ID to send from',
        },
        to: {
          type: 'string',
          description: 'Recipient address or ENS name',
        },
        amount: {
          type: 'string',
          description: 'Amount to send (in ETH/native token)',
        },
        chain: {
          type: 'string',
          enum: ['ethereum', 'base', 'optimism', 'arbitrum', 'polygon'],
          description: 'Chain to send on',
        },
        tokenAddress: {
          type: 'string',
          description: 'Optional ERC20 token address (omit for native token)',
        },
      },
      required: ['walletId', 'to', 'amount', 'chain'],
    },
  },
  {
    name: 'para_sign_and_send',
    description:
      '🔐 REQUIRES HUMAN APPROVAL. Sign and send a crafted transaction. Will prompt the user for explicit approval before signing.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        transactionId: {
          type: 'string',
          description: 'Transaction ID from para_craft_transaction',
        },
      },
      required: ['transactionId'],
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
];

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
    case 'para_create_wallet':
      return {
        content: [
          {
            type: 'text',
            text: `🚧 Wallet creation not yet implemented.\n\nWould create a ${args?.chainType} wallet${args?.project ? ` for project "${args.project}"` : ''}.`,
          },
        ],
      };

    case 'para_list_wallets':
      return {
        content: [
          {
            type: 'text',
            text: `🚧 Wallet listing not yet implemented.\n\nWould list all wallets${args?.project ? ` for project "${args.project}"` : ''}.`,
          },
        ],
      };

    case 'para_get_balance':
      return {
        content: [
          {
            type: 'text',
            text: `🚧 Balance check not yet implemented.\n\nWould check balance for wallet ${args?.walletId} on ${args?.chain}.`,
          },
        ],
      };

    case 'para_craft_transaction':
      return {
        content: [
          {
            type: 'text',
            text: `🚧 Transaction crafting not yet implemented.\n\nWould craft transaction:\n- From: ${args?.walletId}\n- To: ${args?.to}\n- Amount: ${args?.amount}\n- Chain: ${args?.chain}`,
          },
        ],
      };

    case 'para_sign_and_send':
      return {
        content: [
          {
            type: 'text',
            text: `🔐 HUMAN APPROVAL REQUIRED\n\n🚧 Signing not yet implemented.\n\nThis would:\n1. Screen transaction with Blockaid\n2. Show transaction details\n3. Request explicit user approval\n4. Sign with Para MPC if approved`,
          },
        ],
      };

    case 'para_get_supported_chains':
      return {
        content: [
          {
            type: 'text',
            text: `Supported chains:\n\nEVM:\n- Ethereum (mainnet)\n- Base\n- Optimism\n- Arbitrum One\n- Polygon\n\nComing soon:\n- Solana\n- Cosmos chains`,
          },
        ],
      };

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
});

// Start server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Para Wallet MCP Server running on stdio');
}

main().catch(console.error);
