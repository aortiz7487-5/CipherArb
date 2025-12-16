pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract CipherArb is ZamaEthereumConfig {
    
    struct ArbData {
        string arbId;                    
        euint32 encryptedCommand;        
        uint256 publicParam1;          
        uint256 publicParam2;          
        string description;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedCommand; 
        bool isVerified; 
    }
    

    mapping(string => ArbData) public arbData;
    
    string[] public arbIds;
    
    event ArbDataCreated(string indexed arbId, address indexed creator);
    event DecryptionVerified(string indexed arbId, uint32 decryptedCommand);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createArbData(
        string calldata arbId,
        string calldata name,
        externalEuint32 encryptedCommand,
        bytes calldata inputProof,
        uint256 publicParam1,
        uint256 publicParam2,
        string calldata description
    ) external {
        require(bytes(arbData[arbId].arbId).length == 0, "Arb data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedCommand, inputProof)), "Invalid encrypted input");
        
        arbData[arbId] = ArbData({
            arbId: name,
            encryptedCommand: FHE.fromExternal(encryptedCommand, inputProof),
            publicParam1: publicParam1,
            publicParam2: publicParam2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedCommand: 0,
            isVerified: false
        });
        
        FHE.allowThis(arbData[arbId].encryptedCommand);
        
        FHE.makePubliclyDecryptable(arbData[arbId].encryptedCommand);
        
        arbIds.push(arbId);
        
        emit ArbDataCreated(arbId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata arbId, 
        bytes memory abiEncodedClearCommand,
        bytes memory decryptionProof
    ) external {
        require(bytes(arbData[arbId].arbId).length > 0, "Arb data does not exist");
        require(!arbData[arbId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(arbData[arbId].encryptedCommand);
        
        FHE.checkSignatures(cts, abiEncodedClearCommand, decryptionProof);
        
        uint32 decodedCommand = abi.decode(abiEncodedClearCommand, (uint32));
        
        arbData[arbId].decryptedCommand = decodedCommand;
        arbData[arbId].isVerified = true;
        
        emit DecryptionVerified(arbId, decodedCommand);
    }
    
    function getEncryptedCommand(string calldata arbId) external view returns (euint32) {
        require(bytes(arbData[arbId].arbId).length > 0, "Arb data does not exist");
        return arbData[arbId].encryptedCommand;
    }
    
    function getArbData(string calldata arbId) external view returns (
        string memory name,
        uint256 publicParam1,
        uint256 publicParam2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedCommand
    ) {
        require(bytes(arbData[arbId].arbId).length > 0, "Arb data does not exist");
        ArbData storage data = arbData[arbId];
        
        return (
            data.arbId,
            data.publicParam1,
            data.publicParam2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedCommand
        );
    }
    
    function getAllArbIds() external view returns (string[] memory) {
        return arbIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}