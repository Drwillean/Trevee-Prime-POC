import { useState, useMemo, useCallback } from 'react';
import { Search, Download, TrendingUp, TrendingDown, AlertCircle, CheckCircle, BarChart3, Loader, Copy, Check } from 'lucide-react';

export default function TreveePrimeDashboard() {
  const [searchToken, setSearchToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [poolData, setPoolData] = useState([]);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [copiedAddress, setCopiedAddress] = useState('');

  const formatNumber = (num) => {
    if (num >= 1000000) {
      return `$${(num / 1000000).toFixed(2)}M`;
    } else if (num >= 1000) {
      return `$${(num / 1000).toFixed(2)}K`;
    }
    return `$${num.toFixed(2)}`;
  };

  // Network logos component
  const NetworkLogo = ({ network }) => {
    const getNetworkInfo = (network) => {
      switch (network?.toLowerCase()) {
        case 'eth':
        case 'ethereum':
          return { name: 'Ethereum', color: 'bg-blue-500', symbol: 'ETH' };
        case 'arbitrum':
        case 'arb':
          return { name: 'Arbitrum', color: 'bg-cyan-500', symbol: 'ARB' };
        case 'base':
          return { name: 'Base', color: 'bg-blue-600', symbol: 'BASE' };
        case 'polygon':
        case 'matic':
          return { name: 'Polygon', color: 'bg-purple-500', symbol: 'POL' };
        case 'optimism':
          return { name: 'Optimism', color: 'bg-red-500', symbol: 'OP' };
        default:
          return { name: 'Ethereum', color: 'bg-blue-500', symbol: 'ETH' };
      }
    };

    const info = getNetworkInfo(network);
    
    return (
      <div className="flex items-center justify-center">
        <div 
          className={`w-6 h-6 rounded-full ${info.color} flex items-center justify-center text-white text-xs font-bold`}
          title={info.name}
        >
          {info.symbol.substring(0, 1)}
        </div>
      </div>
    );
  };

  // Copy to clipboard function
  const copyToClipboard = async (address) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopiedAddress(address);
      // Clear the copied state after 2 seconds
      setTimeout(() => setCopiedAddress(''), 2000);
    } catch (err) {
      console.error('Failed to copy address:', err);
      // Fallback for older browsers
      const textArea = document.createElement('textarea');
      textArea.value = address;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setCopiedAddress(address);
      setTimeout(() => setCopiedAddress(''), 2000);
    }
  };

  const formatPercentage = (num) => {
    return `${(num * 100).toFixed(2)}%`;
  };

  const calculateEfficiency = (pool) => {
    const tvlScore = Math.min(parseFloat(pool.reserve_in_usd) / 1000000, 100);
    const volumeScore = Math.min(parseFloat(pool.volume_usd?.h24 || 0) / 10000, 100);
    const utilizationScore = tvlScore > 0 ? Math.min((volumeScore / tvlScore) * 10, 100) : 0;
    
    const efficiency = (utilizationScore * 0.4 + volumeScore * 0.3 + Math.min(tvlScore, 50) * 0.3);
    return Math.max(Math.min(Math.round(efficiency), 100), 1);
  };

  const estimateAPR = (pool) => {
    try {
      const tvl = parseFloat(pool.reserve_in_usd || 0);
      const volume24h = parseFloat(pool.volume_usd?.h24 || 0);
      const poolName = (pool.name || '').toLowerCase();
      
      if (tvl === 0 || !tvl || !volume24h) return null;
      
      // Try to extract fee tier from pool name (e.g., "GHO / USDC 0.05%")
      let feeTier = 0.0005; // Default to 0.05% for stablecoin pairs
      
      const feeMatch = poolName.match(/(\d+\.?\d*)%/);
      if (feeMatch) {
        feeTier = parseFloat(feeMatch[1]) / 100;
      } else {
        // Estimate based on pair type
        if (poolName.includes('usdc') || poolName.includes('usdt') || poolName.includes('dai')) {
          feeTier = 0.0005; // 0.05% for stablecoin pairs
        } else if (poolName.includes('weth') || poolName.includes('wbtc')) {
          feeTier = 0.003; // 0.30% for volatile pairs
        } else {
          feeTier = 0.0025; // 0.25% default
        }
      }
      
      // Rough estimation (this is still not accurate for V3)
      const dailyFees = volume24h * feeTier;
      const annualizedFees = dailyFees * 365;
      const roughAPR = (annualizedFees / tvl) * 100;
      
      // Cap at reasonable values and mark as estimate
      return Math.min(Math.max(roughAPR || 0, 0), 100);
    } catch (error) {
      console.error('Error estimating APR:', error);
      return null;
    }
  };

  const getEfficiencyColor = (efficiency) => {
    if (efficiency >= 85) return 'text-green-600 bg-green-50';
    if (efficiency >= 70) return 'text-yellow-600 bg-yellow-50';
    return 'text-red-600 bg-red-50';
  };

  const getEfficiencyIcon = (efficiency) => {
    if (efficiency >= 85) return <CheckCircle className="w-4 h-4" />;
    if (efficiency >= 70) return <AlertCircle className="w-4 h-4" />;
    return <TrendingDown className="w-4 h-4" />;
  };

  const fetchPoolData = useCallback(async (tokenSymbol) => {
    setLoading(true);
    setError('');
    setPoolData([]);

    try {
      // Use our API route instead of direct API call
      const response = await fetch(`/api/pools/${tokenSymbol}`);
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to fetch data');
      }

      const data = await response.json();
      
      if (!data.data || data.data.length === 0) {
        throw new Error(`No liquidity pools found for ${tokenSymbol}`);
      }

      // Log the API response structure for debugging
      console.log('API Response:', data);

      // Process pool data
      const processedPools = data.data.slice(0, 10).map(pool => {
        const attributes = pool.attributes;
        const efficiency = calculateEfficiency(attributes);
        const apr = estimateAPR(attributes);
        const liquidityUtilization = parseFloat(attributes.volume_usd?.h24 || 0) / Math.max(parseFloat(attributes.reserve_in_usd || 1), 1);
        
        // Extract network from pool ID (format: network_pooladdress)
        const network = pool.id?.split('_')[0] || 'eth';
        
        return {
          id: pool.id,
          network: network,
          // Use DEX info from API processing instead of frontend logic
          dex: attributes.identified_dex || 'Unknown DEX',
          pair: attributes.name || 'Unknown Pair',
          tvl: parseFloat(attributes.reserve_in_usd || 0),
          volume24h: parseFloat(attributes.volume_usd?.h24 || 0),
          // Use DEX-specific APR calculation
          apr: attributes.real_apr || null,
          aprSource: attributes.apr_source || null,
          aprDetails: attributes.apr_details || null,
          liquidityUtilization: liquidityUtilization || 0,
          efficiency: efficiency,
          address: attributes.address,
          priceChange24h: parseFloat(attributes.price_change_percentage?.h24 || 0),
          transactions24h: (attributes.transactions?.h24?.buys || 0) + (attributes.transactions?.h24?.sells || 0)
        };
      });

      setPoolData(processedPools);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSearch = async () => {
    if (!searchToken.trim()) return;
    await fetchPoolData(searchToken.trim());
  };

  const analysisData = useMemo(() => {
    if (poolData.length === 0) return null;

    const sortedByEfficiency = [...poolData].sort((a, b) => b.efficiency - a.efficiency);
    const totalTVL = poolData.reduce((sum, pool) => sum + pool.tvl, 0);
    const avgEfficiency = poolData.reduce((sum, pool) => sum + pool.efficiency, 0) / poolData.length;
    
    const best = sortedByEfficiency[0];
    const worst = sortedByEfficiency[sortedByEfficiency.length - 1];

    return {
      bestPool: best,
      worstPool: worst,
      totalTVL,
      avgEfficiency,
      recommendation: {
        action: 'REBALANCE',
        description: `Consider reallocating ${formatNumber(worst.tvl * 0.2)} (20%) from ${worst.dex} to ${best.dex}`,
        impact: `Potential efficiency gain: +${(best.efficiency - worst.efficiency).toFixed(1)} points`,
        priority: best.efficiency - worst.efficiency > 15 ? 'HIGH' : 'MEDIUM'
      }
    };
  }, [poolData]);

  const exportToCSV = () => {
    if (poolData.length === 0) return;

    const headers = ['Network', 'DEX', 'Pool Pair', 'TVL', '24h Volume', 'APR', 'Liquidity Utilization', 'Efficiency Score', 'Contract Address'];
    const rows = poolData.map(pool => [
      pool.network || '',
      pool.dex || '',
      pool.pair || '',
      pool.tvl || 0,
      pool.volume24h || 0,
      pool.apr || 0,
      pool.liquidityUtilization || 0,
      pool.efficiency || 0,
      pool.address || ''
    ]);

    const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${searchToken.toUpperCase()}_pools_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="bg-white rounded-xl shadow-sm p-8 mb-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="text-4xl font-bold text-gray-900 mb-2">Trevee Prime</h1>
              <p className="text-lg text-gray-600">Professional DEX Pool Analytics Dashboard</p>
              {lastUpdated && (
                <p className="text-sm text-gray-500 mt-1">Last updated: {lastUpdated}</p>
              )}
            </div>
            <div className="flex items-center space-x-2 text-sm text-gray-500">
              <BarChart3 className="w-4 h-4" />
              <span>Live DeFi Data</span>
            </div>
          </div>

          {/* Search */}
          <div className="flex items-center space-x-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
              <input
                type="text"
                placeholder="Enter token ticker (GHO, USDC, WETH, WBTC, etc.)"
                value={searchToken}
                onChange={(e) => setSearchToken(e.target.value)}
                className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                onKeyPress={(e) => e.key === 'Enter' && !loading && handleSearch()}
              />
            </div>
            <button
              onClick={handleSearch}
              disabled={!searchToken || loading}
              className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center space-x-2"
            >
              {loading ? (
                <>
                  <Loader className="w-4 h-4 animate-spin" />
                  <span>Analyzing...</span>
                </>
              ) : (
                <span>Analyze</span>
              )}
            </button>
          </div>

          {/* Error Display */}
          {error && (
            <div className="mt-4 p-4 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-start space-x-2">
                <AlertCircle className="w-5 h-5 text-red-600 mt-0.5" />
                <div>
                  <h3 className="text-red-800 font-medium">Error</h3>
                  <p className="text-red-700 text-sm mt-1">{error}</p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Analysis Summary */}
        {analysisData && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
            <div className="bg-white rounded-xl shadow-sm p-6">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Total TVL</h3>
              <p className="text-2xl font-bold text-gray-900">{formatNumber(analysisData.totalTVL)}</p>
            </div>
            <div className="bg-white rounded-xl shadow-sm p-6">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Avg Efficiency</h3>
              <p className="text-2xl font-bold text-gray-900">{analysisData.avgEfficiency.toFixed(1)}</p>
            </div>
            <div className="bg-white rounded-xl shadow-sm p-6">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Best Pool</h3>
              <p className="text-lg font-bold text-green-600">{analysisData.bestPool.dex}</p>
              <p className="text-sm text-gray-500">{analysisData.bestPool.efficiency} efficiency</p>
            </div>
            <div className="bg-white rounded-xl shadow-sm p-6">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Worst Pool</h3>
              <p className="text-lg font-bold text-red-600">{analysisData.worstPool.dex}</p>
              <p className="text-sm text-gray-500">{analysisData.worstPool.efficiency} efficiency</p>
            </div>
          </div>
        )}

        {/* Recommendation */}
        {analysisData && (
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50 rounded-xl p-6 mb-8 border border-blue-200">
            <div className="flex items-start space-x-3">
              <TrendingUp className="w-5 h-5 text-blue-600 mt-1" />
              <div className="flex-1">
                <h3 className="font-semibold text-gray-900 mb-2">Optimization Recommendation</h3>
                <p className="text-gray-700 mb-2">{analysisData.recommendation.description}</p>
                <p className="text-sm text-blue-600 font-medium">{analysisData.recommendation.impact}</p>
                <div className="mt-3">
                  <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium ${
                    analysisData.recommendation.priority === 'HIGH' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800'
                  }`}>
                    {analysisData.recommendation.priority} PRIORITY
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Pool Data Table */}
        {poolData.length > 0 && (
          <div className="bg-white rounded-xl shadow-sm overflow-hidden">
            <div className="p-6 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-xl font-semibold text-gray-900">
                {searchToken.toUpperCase()} Liquidity Pools ({poolData.length})
              </h2>
              <button
                onClick={exportToCSV}
                className="flex items-center space-x-2 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-lg transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Export CSV</span>
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="text-center py-3 px-3 font-medium text-gray-500 w-16">Network</th>
                    <th className="text-left py-3 px-6 font-medium text-gray-500">DEX</th>
                    <th className="text-left py-3 px-6 font-medium text-gray-500">Pool Pair</th>
                    <th className="text-right py-3 px-6 font-medium text-gray-500">TVL</th>
                    <th className="text-right py-3 px-6 font-medium text-gray-500">24h Volume</th>
                    <th className="text-right py-3 px-6 font-medium text-gray-500">APR</th>
                    <th className="text-right py-3 px-6 font-medium text-gray-500">Liquidity Util.</th>
                    <th className="text-right py-3 px-6 font-medium text-gray-500">24h Change</th>
                    <th className="text-center py-3 px-6 font-medium text-gray-500">Efficiency</th>
                  </tr>
                </thead>
                <tbody>
                  {poolData.map((pool, index) => (
                    <tr key={index} className="border-t border-gray-100 hover:bg-gray-50">
                      <td className="py-4 px-3 text-center">
                        <NetworkLogo network={pool.network} />
                      </td>
                      <td className="py-4 px-6">
                        <div className="font-medium text-gray-900">{pool.dex}</div>
                      </td>
                      <td className="py-4 px-6">
                        <div className="font-medium text-gray-900">{pool.pair}</div>
                        <div 
                          className="flex items-center space-x-1 text-xs text-gray-400 hover:text-blue-600 cursor-pointer transition-colors group"
                          onClick={() => copyToClipboard(pool.address)}
                          title="Click to copy full address"
                        >
                          <span className="font-mono">{pool.address?.substring(0, 10)}...</span>
                          {copiedAddress === pool.address ? (
                            <Check className="w-3 h-3 text-green-500" />
                          ) : (
                            <Copy className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-6 text-right font-medium text-gray-900">
                        {formatNumber(pool.tvl)}
                      </td>
                      <td className="py-4 px-6 text-right text-gray-900">
                        {formatNumber(pool.volume24h)}
                      </td>
                      <td className="py-4 px-6 text-right font-medium text-green-600">
                        {pool.apr !== null ? (
                          <div>
                            <span>{pool.apr.toFixed(2)}%</span>
                            {pool.aprSource && (
                              <div className="text-xs text-gray-400">{pool.aprSource}</div>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">N/A</span>
                        )}
                      </td>
                      <td className="py-4 px-6 text-right text-gray-900">
                        {formatPercentage(pool.liquidityUtilization || 0)}
                      </td>
                      <td className={`py-4 px-6 text-right font-medium ${
                        pool.priceChange24h >= 0 ? 'text-green-600' : 'text-red-600'
                      }`}>
                        {pool.priceChange24h >= 0 ? '+' : ''}{pool.priceChange24h.toFixed(2)}%
                      </td>
                      <td className="py-4 px-6">
                        <div className="flex items-center justify-center">
                          <div className={`flex items-center space-x-2 px-3 py-1 rounded-full ${getEfficiencyColor(pool.efficiency)}`}>
                            {getEfficiencyIcon(pool.efficiency)}
                            <span className="font-medium">{pool.efficiency}</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Initial State */}
        {poolData.length === 0 && !loading && !error && (
          <div className="bg-white rounded-xl shadow-sm p-12 text-center">
            <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <BarChart3 className="w-8 h-8 text-blue-600" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 mb-2">Professional DEX Analytics</h3>
            <p className="text-gray-500 mb-6">
              Analyze real-time liquidity distribution across multiple decentralized exchanges
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
              {['GHO', 'USDC', 'WETH', 'WBTC', 'USDT'].map((token) => (
                <button
                  key={token}
                  onClick={() => {setSearchToken(token); fetchPoolData(token);}}
                  className="px-3 py-1 bg-blue-100 hover:bg-blue-200 text-blue-700 rounded-lg transition-colors"
                >
                  Try {token}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}