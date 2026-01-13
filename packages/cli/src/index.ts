#!/usr/bin/env node
/**
 * Para CLI
 *
 * Standalone command-line interface for Para wallet operations.
 */

import { Command } from 'commander';
import {
  createParaClient,
  createBlockaidScreener,
  createOnePasswordClient,
  createTransactionBuilder,
  type ParaClient,
  type ChainType,
  type EVMChain,
} from '@para-wallet-mcp/core';

// Load environment variables
import 'dotenv/config';

// RPC endpoints for different chains
const RPC_ENDPOINTS: Record<EVMChain, string> = {
  ethereum: process.env.ETHEREUM_RPC_URL || 'https://eth.llamarpc.com',
  base: process.env.BASE_RPC_URL || 'https://mainnet.base.org',
  optimism: process.env.OPTIMISM_RPC_URL || 'https://mainnet.optimism.io',
  arbitrum: process.env.ARBITRUM_RPC_URL || 'https://arb1.arbitrum.io/rpc',
  polygon: process.env.POLYGON_RPC_URL || 'https://polygon-rpc.com',
  avalanche: process.env.AVALANCHE_RPC_URL || 'https://api.avax.network/ext/bc/C/rpc',
};

// Create clients from environment
function getParaClient(): ParaClient | null {
  const apiKey = process.env.PARA_API_KEY;
  if (!apiKey) {
    console.error('❌ PARA_API_KEY environment variable not set');
    return null;
  }
  return createParaClient({
    apiKey,
    environment: (process.env.PARA_ENVIRONMENT as 'BETA' | 'PROD') || 'BETA',
  });
}

const program = new Command();

program
  .name('para')
  .description('Para CLI - Non-custodial wallet management')
  .version('0.1.0');

// Auth commands
const auth = program.command('auth').description('Authentication commands');

auth
  .command('login')
  .description('Authenticate with Para')
  .action(async () => {
    const client = getParaClient();
    if (!client) return;

    try {
      await client.init();
      const ready = await client.isReady();
      if (ready) {
        console.log('✅ Already authenticated with Para');
      } else {
        console.log('🔑 Para client initialized. Create a wallet to get started.');
      }
    } catch (error) {
      console.error('❌ Failed to initialize Para client:', error);
    }
  });

auth
  .command('status')
  .description('Check authentication status')
  .action(async () => {
    const client = getParaClient();
    if (!client) return;

    try {
      await client.init();
      const ready = await client.isReady();
      console.log(`Para Status: ${ready ? '✅ Ready' : '⚠️ Not fully initialized'}`);

      const keyShare = client.getUserShare();
      console.log(`Key Shard: ${keyShare ? '✅ Available' : '❌ Not available'}`);
    } catch (error) {
      console.error('❌ Failed to check status:', error);
    }
  });

auth
  .command('logout')
  .description('Logout from Para')
  .action(async () => {
    const client = getParaClient();
    if (!client) return;

    try {
      await client.logout();
      console.log('✅ Logged out successfully');
    } catch (error) {
      console.error('❌ Failed to logout:', error);
    }
  });

// Wallet commands
const wallet = program.command('wallet').description('Wallet management');

wallet
  .command('create')
  .description('Create a new wallet')
  .option('-p, --project <name>', 'Project name to tag the wallet')
  .option('-c, --chain <chain>', 'Chain type (EVM, SOLANA, COSMOS)', 'EVM')
  .action(async (options) => {
    const client = getParaClient();
    if (!client) return;

    try {
      await client.init();

      console.log(`Creating ${options.chain} wallet...`);
      const newWallet = await client.createWallet({
        chainType: options.chain.toUpperCase() as ChainType,
        project: options.project,
      });

      console.log('\n✅ Wallet created successfully!\n');
      console.log(`ID: ${newWallet.id}`);
      console.log(`Address: ${newWallet.address}`);
      console.log(`Chain: ${newWallet.chainType}`);
      if (newWallet.project) {
        console.log(`Project: ${newWallet.project}`);
      }

      // Check if we can store in 1Password
      const keyShare = client.getUserShare();
      if (keyShare) {
        console.log('\n🔐 Key shard available. Use `para 1pass sync` to back up to 1Password.');
      }
    } catch (error) {
      console.error('❌ Failed to create wallet:', error);
    }
  });

wallet
  .command('list')
  .description('List all wallets')
  .option('-p, --project <name>', 'Filter by project name')
  .action(async (options) => {
    const client = getParaClient();
    if (!client) return;

    try {
      await client.init();
      const wallets = await client.listWallets({
        project: options.project,
      });

      if (wallets.length === 0) {
        console.log(options.project
          ? `No wallets found for project "${options.project}".`
          : 'No wallets found. Create one with `para wallet create`.');
        return;
      }

      console.log(`📝 Found ${wallets.length} wallet(s):\n`);
      wallets.forEach((w, i) => {
        console.log(`${i + 1}. ${w.address.slice(0, 6)}...${w.address.slice(-4)}`);
        console.log(`   ID: ${w.id}`);
        console.log(`   Chain: ${w.chainType}`);
        if (w.project) console.log(`   Project: ${w.project}`);
        console.log();
      });
    } catch (error) {
      console.error('❌ Failed to list wallets:', error);
    }
  });

wallet
  .command('export')
  .description('Export wallet for use in other apps')
  .requiredOption('-w, --wallet <id>', 'Wallet ID to export')
  .action(async (options) => {
    const client = getParaClient();
    if (!client) return;

    try {
      await client.init();
      const walletData = await client.getWallet(options.wallet);

      if (!walletData) {
        console.error(`❌ Wallet not found: ${options.wallet}`);
        return;
      }

      console.log('📦 Wallet Export:\n');
      console.log(JSON.stringify({
        id: walletData.id,
        address: walletData.address,
        chainType: walletData.chainType,
        project: walletData.project,
      }, null, 2));

      console.log('\n⚠️ Note: This does not export the key shard. Use 1Password for key backup.');
    } catch (error) {
      console.error('❌ Failed to export wallet:', error);
    }
  });

// 1Password commands
const onepass = program.command('1pass').description('1Password integration');

onepass
  .command('init')
  .description('Initialize 1Password integration')
  .option('-v, --vault <name>', 'Vault name', 'Para Wallets')
  .action(async (options) => {
    const opClient = createOnePasswordClient({ vaultName: options.vault });

    try {
      const status = await opClient.checkStatus();

      if (!status.installed) {
        console.error('❌ 1Password CLI (op) is not installed.');
        console.log('Install from: https://1password.com/downloads/command-line/');
        return;
      }

      if (!status.authenticated) {
        console.error('❌ 1Password CLI is not authenticated.');
        console.log('Run: op signin');
        return;
      }

      await opClient.initVault();
      console.log(`✅ 1Password vault "${options.vault}" is ready.`);
    } catch (error) {
      console.error('❌ Failed to initialize 1Password:', error);
    }
  });

onepass
  .command('sync')
  .description('Sync wallet key shards to 1Password')
  .action(async () => {
    const client = getParaClient();
    if (!client) return;

    const opClient = createOnePasswordClient({
      vaultName: process.env.ONEPASSWORD_VAULT || 'Para Wallets',
    });

    try {
      await client.init();
      const wallets = await client.listWallets();
      const keyShare = client.getUserShare();

      if (!keyShare) {
        console.error('❌ No key share available to sync.');
        return;
      }

      if (wallets.length === 0) {
        console.log('No wallets to sync.');
        return;
      }

      for (const walletData of wallets) {
        try {
          await opClient.storeKeyShare(walletData, keyShare);
          console.log(`✅ Synced key shard for ${walletData.address.slice(0, 6)}...${walletData.address.slice(-4)}`);
        } catch (error) {
          console.error(`❌ Failed to sync ${walletData.id}:`, error);
        }
      }

      console.log('\n✅ Sync complete!');
    } catch (error) {
      console.error('❌ Failed to sync:', error);
    }
  });

onepass
  .command('status')
  .description('Check 1Password integration status')
  .option('-v, --vault <name>', 'Vault name', 'Para Wallets')
  .action(async (options) => {
    const opClient = createOnePasswordClient({ vaultName: options.vault });

    try {
      const status = await opClient.checkStatus();

      console.log('1Password Status:');
      console.log(`  CLI Installed: ${status.installed ? '✅' : '❌'}`);
      console.log(`  Authenticated: ${status.authenticated ? '✅' : '❌'}`);
      console.log(`  Vault "${options.vault}": ${status.vaultExists ? '✅' : '❌'}`);

      if (status.vaultExists) {
        const stored = await opClient.listStoredWallets();
        console.log(`\n📝 Stored wallets: ${stored.length}`);
        stored.forEach(w => {
          console.log(`  • ${w.address.slice(0, 6)}...${w.address.slice(-4)} (${w.chainType})`);
        });
      }
    } catch (error) {
      console.error('❌ Failed to check status:', error);
    }
  });

// Transaction commands
program
  .command('send')
  .description('Send tokens (interactive approval)')
  .argument('<to>', 'Recipient address')
  .argument('<amount>', 'Amount to send')
  .option('-t, --token <address>', 'ERC20 token address (omit for native)')
  .option('-c, --chain <chain>', 'Chain to send on', 'ethereum')
  .option('-w, --wallet <id>', 'Wallet ID to send from')
  .action(async (to, amount, options) => {
    const client = getParaClient();
    if (!client) return;

    const txBuilder = createTransactionBuilder();
    const chain = options.chain as EVMChain;

    try {
      await client.init();

      // Get wallet
      const wallets = await client.listWallets();
      let walletData = options.wallet
        ? wallets.find(w => w.id === options.wallet)
        : wallets[0];

      if (!walletData) {
        console.error('❌ No wallet found. Create one with `para wallet create`.');
        return;
      }

      console.log('\n📝 Transaction Preview:');
      console.log(`  From: ${walletData.address.slice(0, 6)}...${walletData.address.slice(-4)}`);
      console.log(`  To: ${to}`);
      console.log(`  Amount: ${amount} ${options.token ? 'tokens' : txBuilder.getChainConfig(chain)?.nativeCurrency || 'ETH'}`);
      console.log(`  Chain: ${chain}`);

      // Craft transaction
      const amountWei = BigInt(Math.floor(parseFloat(amount) * 1e18));
      let tx;

      if (options.token) {
        tx = txBuilder.craftERC20Transfer({
          from: walletData.address,
          to,
          tokenAddress: options.token,
          amount: amountWei,
          chain,
        });
      } else {
        tx = txBuilder.craftNativeTransfer({
          from: walletData.address,
          to,
          amount: amountWei,
          chain,
        });
      }

      // Screen with Blockaid if available
      const blockaidApiKey = process.env.BLOCKAID_API_KEY;
      if (blockaidApiKey) {
        const screener = createBlockaidScreener({ apiKey: blockaidApiKey });
        const scanResult = await screener.screenTransaction(tx, chain);
        console.log('\n🛡️ Security Assessment:');
        console.log(screener.formatForDisplay(scanResult));

        if (screener.shouldBlock(scanResult)) {
          console.error('\n🚫 Transaction blocked due to security concerns.');
          return;
        }
      } else {
        console.log('\n⚠️ Security screening unavailable (BLOCKAID_API_KEY not set)');
      }

      // Request approval
      console.log('\n⚠️ This action cannot be undone.');
      console.log('🚧 Interactive approval not yet implemented in CLI.');
      console.log('Use the MCP server with Claude Code for human-in-the-loop approval.');

    } catch (error) {
      console.error('❌ Failed to prepare transaction:', error);
    }
  });

// Balance command
program
  .command('balance')
  .description('Check wallet balance')
  .option('-a, --all', 'Show all wallets')
  .option('-w, --wallet <id>', 'Specific wallet to check')
  .option('-c, --chain <chain>', 'Chain to check', 'ethereum')
  .action(async (options) => {
    const client = getParaClient();
    if (!client) return;

    const txBuilder = createTransactionBuilder();
    const chain = options.chain as EVMChain;
    const rpcUrl = RPC_ENDPOINTS[chain];

    try {
      await client.init();
      const wallets = await client.listWallets();

      const walletsToCheck = options.wallet
        ? wallets.filter(w => w.id === options.wallet)
        : options.all
          ? wallets
          : wallets.slice(0, 1);

      if (walletsToCheck.length === 0) {
        console.log('No wallets found.');
        return;
      }

      const chainConfig = txBuilder.getChainConfig(chain);
      const currency = chainConfig?.nativeCurrency || 'ETH';

      console.log(`\n💰 Balances on ${chain}:\n`);

      for (const walletData of walletsToCheck) {
        try {
          const response = await fetch(rpcUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'eth_getBalance',
              params: [walletData.address, 'latest'],
            }),
          });

          const data = await response.json() as { result?: string; error?: { message: string } };
          if (data.error) throw new Error(data.error.message);

          const balanceWei = BigInt(data.result || '0');
          const balanceEth = Number(balanceWei) / 1e18;

          console.log(`${walletData.address.slice(0, 6)}...${walletData.address.slice(-4)}: ${balanceEth.toFixed(6)} ${currency}`);
        } catch (error) {
          console.error(`Failed to get balance for ${walletData.address}:`, error);
        }
      }
    } catch (error) {
      console.error('❌ Failed to check balance:', error);
    }
  });

// Chains command
program
  .command('chains')
  .description('List supported chains')
  .action(() => {
    const txBuilder = createTransactionBuilder();
    const chains = txBuilder.getSupportedChains();

    console.log('\n🔗 Supported EVM Chains:\n');
    chains.forEach(chain => {
      const config = txBuilder.getChainConfig(chain);
      console.log(`  • ${config?.name || chain} (${chain}) - ${config?.nativeCurrency || 'Unknown'}`);
    });

    console.log('\n🔜 Coming soon:');
    console.log('  • Solana');
    console.log('  • Cosmos chains');
  });

program.parse();
