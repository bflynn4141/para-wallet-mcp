/**
 * Core types for Para Wallet MCP
 */

export type ChainType = 'EVM' | 'SOLANA' | 'COSMOS';

export type EVMChain =
  | 'ethereum'
  | 'base'
  | 'optimism'
  | 'arbitrum'
  | 'polygon'
  | 'avalanche';

export interface Wallet {
  id: string;
  address: string;
  chainType: ChainType;
  chain?: EVMChain;
  project?: string;
  createdAt: Date;
  isPregenerated: boolean;
  isClaimed: boolean;
}

export interface TransactionRequest {
  from: string;
  to: string;
  value?: bigint;
  data?: `0x${string}`;
  chainId: number;
  gasLimit?: bigint;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
}

export interface BlockaidScanResult {
  resultType: 'Benign' | 'Warning' | 'Malicious';
  riskScore: number;
  description?: string;
  threats: string[];
}

export interface SigningApprovalRequest {
  wallet: Wallet;
  transaction: TransactionRequest;
  blockaidResult: BlockaidScanResult;
  humanReadable: {
    action: string;
    amount?: string;
    amountUSD?: string;
    gasEstimate?: string;
    gasEstimateUSD?: string;
  };
}

export interface ParaConfig {
  apiKey: string;
  environment: 'BETA' | 'PROD';
}

export interface BlockaidConfig {
  apiKey: string;
  environment?: 'client' | 'production';
}

export interface OnePasswordConfig {
  vaultName: string;
}

export interface CoreConfig {
  para: ParaConfig;
  blockaid?: BlockaidConfig;
  onePassword?: OnePasswordConfig;
}
