/**
 * Transaction Building
 *
 * Handles crafting unsigned transactions for EVM and Solana chains.
 */

import type { TransactionRequest, EVMChain } from '../types.js';

// Chain configurations
const CHAIN_CONFIG: Record<
  EVMChain,
  { chainId: number; name: string; nativeCurrency: string }
> = {
  ethereum: { chainId: 1, name: 'Ethereum', nativeCurrency: 'ETH' },
  base: { chainId: 8453, name: 'Base', nativeCurrency: 'ETH' },
  optimism: { chainId: 10, name: 'Optimism', nativeCurrency: 'ETH' },
  arbitrum: { chainId: 42161, name: 'Arbitrum One', nativeCurrency: 'ETH' },
  polygon: { chainId: 137, name: 'Polygon', nativeCurrency: 'MATIC' },
  avalanche: { chainId: 43114, name: 'Avalanche', nativeCurrency: 'AVAX' },
};

export class TransactionBuilder {
  /**
   * Craft an unsigned ETH/native token transfer
   */
  craftNativeTransfer(params: {
    from: string;
    to: string;
    amount: bigint;
    chain: EVMChain;
  }): TransactionRequest {
    const config = CHAIN_CONFIG[params.chain];
    if (!config) {
      throw new Error(`Unsupported chain: ${params.chain}`);
    }

    return {
      from: params.from,
      to: params.to,
      value: params.amount,
      chainId: config.chainId,
    };
  }

  /**
   * Craft an unsigned ERC20 token transfer
   */
  craftERC20Transfer(params: {
    from: string;
    to: string;
    tokenAddress: string;
    amount: bigint;
    chain: EVMChain;
  }): TransactionRequest {
    const config = CHAIN_CONFIG[params.chain];
    if (!config) {
      throw new Error(`Unsupported chain: ${params.chain}`);
    }

    // ERC20 transfer function selector: transfer(address,uint256)
    const functionSelector = '0xa9059cbb';

    // Encode parameters
    const toAddressPadded = params.to.toLowerCase().replace('0x', '').padStart(64, '0');
    const amountHex = params.amount.toString(16).padStart(64, '0');

    const data = `${functionSelector}${toAddressPadded}${amountHex}` as `0x${string}`;

    return {
      from: params.from,
      to: params.tokenAddress,
      value: 0n,
      data,
      chainId: config.chainId,
    };
  }

  /**
   * Craft an unsigned contract call
   */
  craftContractCall(params: {
    from: string;
    contractAddress: string;
    data: `0x${string}`;
    value?: bigint;
    chain: EVMChain;
  }): TransactionRequest {
    const config = CHAIN_CONFIG[params.chain];
    if (!config) {
      throw new Error(`Unsupported chain: ${params.chain}`);
    }

    return {
      from: params.from,
      to: params.contractAddress,
      value: params.value || 0n,
      data: params.data,
      chainId: config.chainId,
    };
  }

  /**
   * Format transaction for human-readable display
   */
  formatForDisplay(tx: TransactionRequest): {
    action: string;
    from: string;
    to: string;
    amount?: string;
    chain: string;
  } {
    const chainEntry = Object.entries(CHAIN_CONFIG).find(
      ([, config]) => config.chainId === tx.chainId
    );
    const chainInfo = chainEntry
      ? { chainKey: chainEntry[0], ...chainEntry[1] }
      : { chainKey: 'unknown', name: 'Unknown', chainId: 0, nativeCurrency: 'ETH' };

    let action = 'Contract interaction';
    let amount: string | undefined;

    if (tx.value && tx.value > 0n && (!tx.data || tx.data === '0x')) {
      action = `Send ${chainInfo.nativeCurrency}`;
      // Format with 18 decimals
      const ethValue = Number(tx.value) / 1e18;
      amount = `${ethValue.toFixed(6)} ${chainInfo.nativeCurrency}`;
    } else if (tx.data?.startsWith('0xa9059cbb')) {
      action = 'ERC20 Transfer';
    }

    return {
      action,
      from: `${tx.from.slice(0, 6)}...${tx.from.slice(-4)}`,
      to: `${tx.to.slice(0, 6)}...${tx.to.slice(-4)}`,
      amount,
      chain: chainInfo.name,
    };
  }

  /**
   * Get chain configuration
   */
  getChainConfig(chain: EVMChain) {
    return CHAIN_CONFIG[chain];
  }

  /**
   * List supported chains
   */
  getSupportedChains(): EVMChain[] {
    return Object.keys(CHAIN_CONFIG) as EVMChain[];
  }
}

export function createTransactionBuilder(): TransactionBuilder {
  return new TransactionBuilder();
}
