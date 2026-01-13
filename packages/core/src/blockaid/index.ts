/**
 * Blockaid Integration
 *
 * Handles transaction screening and threat detection before human approval.
 */

import type { BlockaidConfig, BlockaidScanResult, TransactionRequest } from '../types.js';

// Blockaid SDK types (simplified)
interface BlockaidClient {
  evm: {
    jsonRpc: {
      scan: (params: {
        chain: string;
        data: {
          method: string;
          params: unknown[];
        };
        metadata?: Record<string, string>;
      }) => Promise<{
        validation: {
          result_type: 'Benign' | 'Warning' | 'Malicious';
          description?: string;
          features?: Array<{ type: string; description: string }>;
        };
      }>;
    };
  };
}

export class BlockaidScreener {
  private client: BlockaidClient | null = null;
  private config: BlockaidConfig;

  constructor(config: BlockaidConfig) {
    this.config = config;
  }

  /**
   * Initialize the Blockaid client
   */
  private async getClient(): Promise<BlockaidClient> {
    if (!this.client) {
      // Dynamic import to avoid bundling issues
      const Blockaid = await import('@blockaid/client');
      this.client = new Blockaid.default({
        apiKey: this.config.apiKey,
        environment: this.config.environment || 'client',
      }) as unknown as BlockaidClient;
    }
    return this.client;
  }

  /**
   * Screen a transaction for potential threats
   */
  async screenTransaction(
    transaction: TransactionRequest,
    chainName: string = 'ethereum'
  ): Promise<BlockaidScanResult> {
    try {
      const client = await this.getClient();

      const response = await client.evm.jsonRpc.scan({
        chain: chainName,
        data: {
          method: 'eth_sendTransaction',
          params: [
            {
              from: transaction.from,
              to: transaction.to,
              value: transaction.value
                ? `0x${transaction.value.toString(16)}`
                : '0x0',
              data: transaction.data || '0x',
              gas: transaction.gasLimit
                ? `0x${transaction.gasLimit.toString(16)}`
                : undefined,
            },
          ],
        },
        metadata: {
          origin: 'para-wallet-mcp',
        },
      });

      const threats: string[] = [];
      if (response.validation.features) {
        for (const feature of response.validation.features) {
          threats.push(`${feature.type}: ${feature.description}`);
        }
      }

      // Calculate risk score based on result type
      let riskScore = 0;
      switch (response.validation.result_type) {
        case 'Benign':
          riskScore = 10;
          break;
        case 'Warning':
          riskScore = 50;
          break;
        case 'Malicious':
          riskScore = 90;
          break;
      }

      return {
        resultType: response.validation.result_type,
        riskScore,
        description: response.validation.description,
        threats,
      };
    } catch (error) {
      // If Blockaid fails, return unknown risk (don't block)
      console.error('Blockaid screening failed:', error);
      return {
        resultType: 'Warning',
        riskScore: 50,
        description: 'Unable to screen transaction - Blockaid unavailable',
        threats: ['SCREENING_UNAVAILABLE'],
      };
    }
  }

  /**
   * Format scan result for human display
   */
  formatForDisplay(result: BlockaidScanResult): string {
    const emoji =
      result.resultType === 'Benign'
        ? '✅'
        : result.resultType === 'Warning'
          ? '⚠️'
          : '🚫';

    let display = `${emoji} ${result.resultType.toUpperCase()}`;

    if (result.description) {
      display += `: ${result.description}`;
    }

    if (result.threats.length > 0) {
      display += '\n\nThreats detected:';
      for (const threat of result.threats) {
        display += `\n  • ${threat}`;
      }
    }

    return display;
  }

  /**
   * Check if transaction should be blocked
   */
  shouldBlock(result: BlockaidScanResult): boolean {
    return result.resultType === 'Malicious';
  }
}

export function createBlockaidScreener(
  config: BlockaidConfig
): BlockaidScreener {
  return new BlockaidScreener(config);
}
