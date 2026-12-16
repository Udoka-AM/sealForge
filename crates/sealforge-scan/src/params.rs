use zcash_protocol::{
    consensus::{BlockHeight, MainNetwork, NetworkType, NetworkUpgrade, Parameters, TestNetwork},
    local_consensus::LocalNetwork,
};

/// Consensus parameters for the networks sealForge runs on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ChainParams {
    Mainnet,
    Testnet,
    /// Local regtest chain (scripts/regtest.sh): every upgrade through Ironwood
    /// (NU6.3) active from height 1, NU7 off.
    Regtest(LocalNetwork),
}

impl ChainParams {
    pub fn regtest() -> Self {
        Self::Regtest(
            LocalNetwork::new(&[(NetworkUpgrade::Nu6_3, BlockHeight::from_u32(1))])
                .expect("upgrades through NU6.3 activate in order"),
        )
    }
}

impl Parameters for ChainParams {
    fn network_type(&self) -> NetworkType {
        match self {
            Self::Mainnet => NetworkType::Main,
            Self::Testnet => NetworkType::Test,
            Self::Regtest(_) => NetworkType::Regtest,
        }
    }

    fn activation_height(&self, nu: NetworkUpgrade) -> Option<BlockHeight> {
        match self {
            Self::Mainnet => MainNetwork.activation_height(nu),
            Self::Testnet => TestNetwork.activation_height(nu),
            Self::Regtest(local) => local.activation_height(nu),
        }
    }
}
