import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface ArbitrageData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  timestamp: number;
  creator: string;
  isVerified?: boolean;
  decryptedValue?: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [arbitrages, setArbitrages] = useState<ArbitrageData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingArbitrage, setCreatingArbitrage] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newArbitrageData, setNewArbitrageData] = useState({ name: "", value: "", description: "" });
  const [selectedArbitrage, setSelectedArbitrage] = useState<ArbitrageData | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [stats, setStats] = useState({ total: 0, verified: 0, averageValue: 0, recent: 0 });

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setArbitrages([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const arbitrageList: ArbitrageData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          arbitrageList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      setArbitrages(arbitrageList);
      updateStats(arbitrageList);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data from blockchain" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setArbitrages([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (data: ArbitrageData[]) => {
    const total = data.length;
    const verified = data.filter(d => d.isVerified).length;
    const averageValue = total > 0 ? data.reduce((sum, d) => sum + d.publicValue1, 0) / total : 0;
    const recent = data.filter(d => Date.now()/1000 - d.timestamp < 60 * 60 * 24).length;
    setStats({ total, verified, averageValue, recent });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet to create arbitrage" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please wait for FHEVM initialization to complete" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createArbitrage = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized. Please try again." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingArbitrage(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating arbitrage with Zama FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      const numericValue = parseInt(newArbitrageData.value) || 0;
      const businessId = `arb-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, numericValue);
      const tx = await contract.createBusinessData(
        businessId,
        newArbitrageData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        newArbitrageData.description
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for transaction confirmation..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Arbitrage created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewArbitrageData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingArbitrage(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Please connect your wallet to decrypt data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized. Please wait for initialization to complete." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption on-chain..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data is already verified on-chain" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const filteredArbitrages = arbitrages.filter(arb => 
    arb.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    arb.description.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const totalPages = Math.ceil(filteredArbitrages.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedArbitrages = filteredArbitrages.slice(startIndex, startIndex + itemsPerPage);

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Cipher Arbitrage Shield...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Cipher Arbitrage Shield</h1>
          <p>Hide transaction sequences with FHE encryption</p>
        </div>
        <div className="header-actions">
          <button onClick={() => {
            const contract = getContractReadOnly();
            if (contract) {
              contract.then(c => c.isAvailable()).then(() => {
                setTransactionStatus({ visible: true, status: "success", message: "Contract is available" });
                setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
              }).catch(() => {
                setTransactionStatus({ visible: true, status: "error", message: "Contract not available" });
                setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
              });
            }
          }} className="available-btn">Check Available</button>
          <button onClick={handleCreateClick} className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>
            + New Arbitrage
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content-container">
        <div className="dashboard-panel">
          <h2>Arbitrage Statistics</h2>
          <div className="stats-grid">
            <div className="stat-card">
              <h3>Total Arbitrages</h3>
              <div className="stat-value">{stats.total}</div>
              <div className="stat-trend">+{stats.recent} today</div>
            </div>
            <div className="stat-card">
              <h3>Verified Data</h3>
              <div className="stat-value">{stats.verified}/{stats.total}</div>
              <div className="stat-trend">FHE Protected</div>
            </div>
            <div className="stat-card">
              <h3>Avg Value</h3>
              <div className="stat-value">{stats.averageValue.toFixed(1)}</div>
              <div className="stat-trend">Encrypted Integer</div>
            </div>
          </div>
        </div>

        <div className="dashboard-panel">
          <h2>FHE Encryption Flow</h2>
          <div className="flow-chart">
            <div className="flow-step">
              <div className="step-icon">1</div>
              <div className="step-content">
                <h4>Encrypt Integer</h4>
                <p>Encrypt arbitrage data with Zama FHE</p>
              </div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">2</div>
              <div className="step-content">
                <h4>Store On-chain</h4>
                <p>Encrypted data stored on blockchain</p>
              </div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">3</div>
              <div className="step-content">
                <h4>Offline Decrypt</h4>
                <p>Client performs offline decryption</p>
              </div>
            </div>
            <div className="flow-arrow">→</div>
            <div className="flow-step">
              <div className="step-icon">4</div>
              <div className="step-content">
                <h4>Verify On-chain</h4>
                <p>Submit proof for FHE verification</p>
              </div>
            </div>
          </div>
        </div>

        <div className="dashboard-panel">
          <div className="panel-header">
            <h2>Arbitrage List</h2>
            <div className="panel-controls">
              <input 
                type="text" 
                className="search-input" 
                placeholder="Search arbitrages..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          <div className="arbitrage-list">
            {paginatedArbitrages.length === 0 ? (
              <div className="no-data">
                <p>No arbitrages found</p>
                <button onClick={handleCreateClick} className="create-btn">
                  Create First Arbitrage
                </button>
              </div>
            ) : paginatedArbitrages.map((arb, index) => (
              <div className="arbitrage-item" key={index} onClick={() => setSelectedArbitrage(arb)}>
                <div className="arbitrage-title">{arb.name}</div>
                <div className="arbitrage-meta">
                  <span>Value: {arb.publicValue1}</span>
                  <span>Created: {new Date(arb.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="arbitrage-status">
                  Status: {arb.isVerified ? "✅ Verified" : "🔓 Pending Verification"}
                  {arb.isVerified && arb.decryptedValue && (
                    <span className="verified-value">Decrypted: {arb.decryptedValue}</span>
                  )}
                </div>
                <div className="arbitrage-creator">Creator: {arb.creator.substring(0, 6)}...{arb.creator.substring(38)}</div>
              </div>
            ))}
          </div>
          
          {totalPages > 1 && (
            <div className="pagination">
              <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1}>
                Previous
              </button>
              <span>Page {currentPage} of {totalPages}</span>
              <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}>
                Next
              </button>
            </div>
          )}
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Arbitrage</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Encryption</strong>
                <p>Arbitrage value will be encrypted with Zama FHE (Integer only)</p>
              </div>
              <div className="form-group">
                <label>Arbitrage Name *</label>
                <input 
                  type="text" 
                  value={newArbitrageData.name} 
                  onChange={(e) => setNewArbitrageData({...newArbitrageData, name: e.target.value})} 
                  placeholder="Enter arbitrage name..." 
                />
              </div>
              <div className="form-group">
                <label>Value (Integer only) *</label>
                <input 
                  type="number" 
                  value={newArbitrageData.value} 
                  onChange={(e) => setNewArbitrageData({...newArbitrageData, value: e.target.value})} 
                  placeholder="Enter value..." 
                  step="1"
                  min="0"
                />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
              <div className="form-group">
                <label>Description *</label>
                <input 
                  type="text" 
                  value={newArbitrageData.description} 
                  onChange={(e) => setNewArbitrageData({...newArbitrageData, description: e.target.value})} 
                  placeholder="Enter description..." 
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createArbitrage} 
                disabled={creatingArbitrage || isEncrypting || !newArbitrageData.name || !newArbitrageData.value || !newArbitrageData.description} 
                className="submit-btn"
              >
                {creatingArbitrage || isEncrypting ? "Encrypting and Creating..." : "Create Arbitrage"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedArbitrage && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Arbitrage Details</h2>
              <button onClick={() => setSelectedArbitrage(null)} className="close-modal">&times;</button>
            </div>
            <div className="modal-body">
              <div className="info-grid">
                <div className="info-item">
                  <span>Name:</span>
                  <strong>{selectedArbitrage.name}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedArbitrage.creator.substring(0, 6)}...{selectedArbitrage.creator.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Date:</span>
                  <strong>{new Date(selectedArbitrage.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="info-item">
                  <span>Public Value:</span>
                  <strong>{selectedArbitrage.publicValue1}</strong>
                </div>
              </div>
              <div className="data-section">
                <h3>Encrypted Data</h3>
                <div className="data-row">
                  <div className="data-label">Encrypted Value:</div>
                  <div className="data-value">
                    {selectedArbitrage.isVerified && selectedArbitrage.decryptedValue ? 
                      `${selectedArbitrage.decryptedValue} (Verified)` : 
                      "🔒 FHE Encrypted Integer"
                    }
                  </div>
                  {!isConnected ? (
                    <button className="decrypt-btn disabled" title="Connect wallet to decrypt">
                      🔐 Connect to Decrypt
                    </button>
                  ) : !isInitialized ? (
                    <button className="decrypt-btn disabled" title="FHEVM initializing...">
                      ⏳ Initializing...
                    </button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${selectedArbitrage.isVerified ? 'decrypted' : ''}`}
                      onClick={() => handleDecryptClick(selectedArbitrage.id)}
                      disabled={fheIsDecrypting}
                    >
                      {fheIsDecrypting ? "🔓 Verifying..." : selectedArbitrage.isVerified ? "✅ Verified" : "🔓 Verify Decryption"}
                    </button>
                  )}
                </div>
                <div className="fhe-info">
                  <div className="fhe-icon">🔐</div>
                  <div>
                    <strong>FHE Self-Relaying Decryption</strong>
                    <p>Data is encrypted on-chain. Click "Verify Decryption" to perform offline decryption and on-chain verification.</p>
                  </div>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={() => setSelectedArbitrage(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;