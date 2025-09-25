export default async function handler(req, res) {
    if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Method not allowed' });
    }
  
    const { token } = req.query;
    
    const tokenAddresses = {
      'GHO': '0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f',
      'USDC': '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      'USDT': '0xdac17f958d2ee523a2206206994597c13d831ec7',
      'SUSDE': '0x9d39a5de30e57443bff2a8307a4256c8797a3497',
      'WETH': '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
      'WSTETH': '0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0',
      'RETH': '0xae78736cd615f374d3085123a210448e74fc6393',
      'WBTC': '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
      'TBTC': '0x18084fba666a33d37592fa2633fd49a74dd93a88',
      'LBTC': '0x8236a87084f8b84306f72f2618a5634494'
    };
  
    const tokenAddress = tokenAddresses[token.toUpperCase()];
    if (!tokenAddress) {
      return res.status(400).json({ 
        error: `Token ${token} not supported. Available: ${Object.keys(tokenAddresses).join(', ')}` 
      });
    }
  
    // Enhanced Curve APR calculation system
    const CURVE_API_BASE = 'https://api.curve.fi/api';
    const BLOCKCHAIN_IDS = {
      ethereum: 'ethereum',
      arbitrum: 'arbitrum',
      polygon: 'polygon',
      optimism: 'optimism',
      base: 'base'
    };
  
    /**
     * Fetch all gauges from Curve API
     */
    const fetchCurveGauges = async () => {
      try {
        console.log('Fetching Curve gauge data...');
        const response = await fetch(`${CURVE_API_BASE}/getAllGauges`, {
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'TreveePrime/1.0'
          }
        });
  
        if (!response.ok) {
          throw new Error(`Curve gauges API failed: ${response.status}`);
        }
  
        const data = await response.json();
        console.log(`Fetched ${Object.keys(data.data || {}).length} gauge entries`);
        return data.data || {};
      } catch (error) {
        console.error('Error fetching Curve gauges:', error);
        return {};
      }
    };
  
    /**
     * Fetch comprehensive Curve APY data
     */
    const fetchCurveAPYData = async (blockchainId) => {
      const promises = [
        fetch(`${CURVE_API_BASE}/getBaseApys/${blockchainId}`).then(r => r.ok ? r.json() : { data: {} }),
        fetch(`${CURVE_API_BASE}/getFactoGaugesCrvRewards/${blockchainId}`).then(r => r.ok ? r.json() : { data: {} }),
        fetch(`${CURVE_API_BASE}/getFactoryAPYs/${blockchainId}/crypto`).then(r => r.ok ? r.json() : { data: {} }),
        fetch(`${CURVE_API_BASE}/getFactoryAPYs/${blockchainId}/stable`).then(r => r.ok ? r.json() : { data: {} }),
        fetch(`${CURVE_API_BASE}/getSubgraphData/${blockchainId}`).then(r => r.ok ? r.json() : { poolData: {} })
      ];
  
      try {
        const [baseApys, crvRewards, factoryCrypto, factoryStable, subgraphData] = await Promise.all(promises);
        
        return {
          baseApys: baseApys.data || {},
          crvRewards: crvRewards.data || {},
          factoryApys: {
            crypto: factoryCrypto.data || {},
            stable: factoryStable.data || {}
          },
          subgraphData: subgraphData.poolData || {}
        };
      } catch (error) {
        console.error(`Error fetching Curve APY data for ${blockchainId}:`, error);
        return {
          baseApys: {},
          crvRewards: {},
          factoryApys: { crypto: {}, stable: {} },
          subgraphData: {}
        };
      }
    };
  
    /**
     * Create pool-to-gauge mapping
     */
    const createPoolGaugeMapping = (gaugeData) => {
      const mapping = new Map();
      
      Object.entries(gaugeData).forEach(([gaugeAddress, gaugeInfo]) => {
        if (gaugeInfo.lpToken) {
          const poolAddress = gaugeInfo.lpToken.toLowerCase();
          const normalizedGaugeAddress = gaugeAddress.toLowerCase();
          
          mapping.set(poolAddress, {
            gaugeAddress: normalizedGaugeAddress,
            poolName: gaugeInfo.poolName || gaugeInfo.name,
            isKilled: gaugeInfo.is_killed || false,
            blockchain: gaugeInfo.side_chain || 'ethereum'
          });
        }
      });
      
      console.log(`Created gauge mapping for ${mapping.size} pools`);
      return mapping;
    };
  
    /**
     * Calculate comprehensive Curve APR
     */
    const calculateCurveAPR = (poolAddress, gaugeMapping, apyData) => {
      const poolAddr = poolAddress.toLowerCase();
      const gaugeInfo = gaugeMapping.get(poolAddr);
      
      if (!gaugeInfo || gaugeInfo.isKilled) {
        return null;
      }
  
      let totalApr = 0;
      let details = [];
      
      // Base APY from trading fees
      const baseApr = parseFloat(apyData.baseApys[poolAddr]) || 0;
      if (baseApr > 0) {
        totalApr += baseApr;
        details.push(`Base: ${baseApr.toFixed(2)}%`);
      }
      
      // CRV rewards from gauge
      const crvApr = parseFloat(apyData.crvRewards[gaugeInfo.gaugeAddress]) || 0;
      if (crvApr > 0) {
        totalApr += crvApr;
        details.push(`CRV: ${crvApr.toFixed(2)}%`);
      }
      
      // Factory APYs (try both crypto and stable)
      const factoryCryptoApr = parseFloat(apyData.factoryApys.crypto[poolAddr]) || 0;
      const factoryStableApr = parseFloat(apyData.factoryApys.stable[poolAddr]) || 0;
      const factoryApr = Math.max(factoryCryptoApr, factoryStableApr);
      
      if (factoryApr > 0) {
        totalApr += factoryApr;
        details.push(`Factory: ${factoryApr.toFixed(2)}%`);
      }
      
      // Additional rewards from subgraph
      const subgraphPool = apyData.subgraphData[poolAddr];
      if (subgraphPool && subgraphPool.additionalRewardsApr) {
        const additionalApr = parseFloat(subgraphPool.additionalRewardsApr) || 0;
        if (additionalApr > 0) {
          totalApr += additionalApr;
          details.push(`Rewards: ${additionalApr.toFixed(2)}%`);
        }
      }
      
      return {
        totalApr: Math.max(totalApr, 0),
        details: details.join(' + ') || 'No rewards',
        gaugeAddress: gaugeInfo.gaugeAddress
      };
    };
  
    // Uniswap V3 APR calculation (unchanged)
    const calculateUniswapAPR = (pool) => {
      try {
        const poolName = pool.name?.toLowerCase() || '';
        const tvl = parseFloat(pool.reserve_in_usd || 0);
        const volume24h = parseFloat(pool.volume_usd?.h24 || 0);
        
        if (tvl <= 0 || volume24h <= 0) return null;
        
        let feeTier = 0.0005; // Default 0.05%
        const feeMatch = poolName.match(/(\d+\.?\d*)%/);
        if (feeMatch) {
          feeTier = parseFloat(feeMatch[1]) / 100;
        } else {
          if (poolName.includes('usdc') || poolName.includes('usdt') || poolName.includes('dai')) {
            feeTier = 0.0005;
          } else if (poolName.includes('weth')) {
            feeTier = 0.003;
          } else {
            feeTier = 0.0025;
          }
        }
        
        const dailyFees = volume24h * feeTier;
        const apr = (dailyFees * 365 / tvl) * 100;
        
        return {
          apr: Math.min(Math.max(apr, 0), 200),
          feeTier: feeTier * 100,
          method: 'Volume-based calculation'
        };
        
      } catch (error) {
        console.error('Uniswap APR calculation error:', error);
        return null;
      }
    };
  
    // DEX identification (unchanged)
    const identifyDEX = (pool) => {
      const attributes = pool.attributes || {};
      
      if (attributes.dex) return formatDEXName(attributes.dex);
      if (pool.relationships?.dex?.data?.id) return formatDEXName(pool.relationships.dex.data.id);
  
      const poolName = (attributes.name || '').toLowerCase();
      
      if (poolName.includes('fluid')) return 'Fluid';
      if (poolName.includes('curve')) return 'Curve';
      if (poolName.includes('balancer')) return 'Balancer';
      if (poolName.includes('sushiswap') || poolName.includes('sushi')) return 'SushiSwap';
      if (poolName.includes('uniswap v3') || poolName.match(/\w+\s*\/\s*\w+\s+\d+\.\d+%/)) return 'Uniswap V3';
      if (poolName.includes('uniswap v2')) return 'Uniswap V2';
      if (poolName.includes('uniswap')) return 'Uniswap V3';
      if (poolName.includes('aerodrome')) return 'Aerodrome';
      if (poolName.includes(' / ') && poolName.includes('%')) return 'Uniswap V3';
      
      return 'Unknown DEX';
    };
  
    const formatDEXName = (dexString) => {
      const dexLower = dexString.toLowerCase();
      
      if (dexLower.includes('uniswap_v3') || dexLower.includes('uniswap-v3')) return 'Uniswap V3';
      if (dexLower.includes('uniswap_v2') || dexLower.includes('uniswap-v2')) return 'Uniswap V2';
      if (dexLower.includes('uniswap')) return 'Uniswap V3';
      if (dexLower.includes('curve')) return 'Curve';
      if (dexLower.includes('balancer')) return 'Balancer';
      if (dexLower.includes('sushiswap')) return 'SushiSwap';
      if (dexLower.includes('fluid')) return 'Fluid';
      if (dexLower.includes('aerodrome')) return 'Aerodrome';
      
      return dexString;
    };
  
    try {
      console.log(`\n=== Processing ${token.toUpperCase()} pools with enhanced Curve APR ===`);
  
      // Fetch pool data and Curve data in parallel
      const [poolsResponse, gaugeData] = await Promise.all([
        fetch(`https://api.geckoterminal.com/api/v2/networks/eth/tokens/${tokenAddress}/pools?include=base_token,quote_token,dex&page=1`, {
          headers: {
            'Accept': 'application/json',
            'User-Agent': 'TreveePrime/1.0',
          },
        }),
        fetchCurveGauges()
      ]);
  
      if (!poolsResponse.ok) {
        throw new Error(`GeckoTerminal API Error: ${poolsResponse.status}`);
      }
  
      const poolsData = await poolsResponse.json();
      console.log(`Found ${poolsData.data?.length || 0} pools from GeckoTerminal`);
  
      // Create gauge mapping
      const gaugeMapping = createPoolGaugeMapping(gaugeData);
  
      // Fetch Curve APY data for Ethereum (extend for other chains as needed)
      const curveAPYData = await fetchCurveAPYData('ethereum');
  
      if (poolsData.data && Array.isArray(poolsData.data)) {
        poolsData.data = poolsData.data.map((pool, index) => {
          const dexName = identifyDEX(pool);
          const poolAddress = pool.attributes?.address?.toLowerCase();
          
          if (!pool.attributes) pool.attributes = {};
          pool.attributes.identified_dex = dexName;
          
          let aprValue = null;
          let aprSource = null;
          let aprDetails = null;
          
          console.log(`\nPool ${index + 1}: ${pool.attributes.name}`);
          console.log(`  Address: ${poolAddress}`);
          console.log(`  DEX: ${dexName}`);
          
          // Enhanced Curve APR calculation
          if (dexName === 'Curve') {
            const curveResult = calculateCurveAPR(poolAddress, gaugeMapping, curveAPYData);
            
            if (curveResult && curveResult.totalApr > 0) {
              aprValue = curveResult.totalApr;
              aprSource = 'Curve Official APIs';
              aprDetails = curveResult.details;
              console.log(`  Curve APR: ${aprValue.toFixed(2)}% (${aprDetails})`);
              console.log(`  Gauge: ${curveResult.gaugeAddress}`);
            } else {
              // Fallback estimation for pools without gauge data
              const tvl = parseFloat(pool.attributes.reserve_in_usd || 0);
              const volume24h = parseFloat(pool.attributes.volume_usd?.h24 || 0);
              
              if (tvl > 0 && volume24h > 0) {
                const tradingApr = (volume24h * 0.0004 * 365 / tvl) * 100;
                const estimatedCrvRewards = 2; // Conservative estimate
                aprValue = tradingApr + estimatedCrvRewards;
                aprSource = 'Estimated';
                aprDetails = `Trading: ${tradingApr.toFixed(1)}% + CRV: ~${estimatedCrvRewards}%`;
                console.log(`  Curve APR (estimated): ${aprValue.toFixed(2)}% (${aprDetails})`);
              }
            }
          }
          // Uniswap APR calculation (unchanged)
          else if (dexName.includes('Uniswap')) {
            const uniData = calculateUniswapAPR(pool.attributes);
            if (uniData && typeof uniData.apr === 'number') {
              aprValue = parseFloat(uniData.apr) || 0;
              aprSource = 'Calculated';
              aprDetails = `${uniData.feeTier}% fee tier`;
              console.log(`  APR: ${aprValue.toFixed(2)}% (${aprDetails})`);
            }
          }
          else {
            console.log(`  APR: No calculation method for ${dexName}`);
          }
          
          // Set APR values
          if (aprValue !== null && typeof aprValue === 'number' && aprValue > 0) {
            pool.attributes.real_apr = Number(aprValue);
            pool.attributes.apr_source = String(aprSource || '');
            pool.attributes.apr_details = String(aprDetails || '');
          } else {
            pool.attributes.real_apr = null;
            pool.attributes.apr_source = null;
            pool.attributes.apr_details = null;
          }
          
          return pool;
        });
      }
  
      console.log(`=== Processed ${poolsData.data?.length || 0} pools ===\n`);
      res.status(200).json(poolsData);
      
    } catch (error) {
      console.error('API Error:', error);
      res.status(500).json({ 
        error: error.message || 'Failed to fetch pool data' 
      });
    }
  }