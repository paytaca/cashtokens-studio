import { RouteRecordRaw } from 'vue-router';
import { settings } from 'src/settings';

const registryRoutesProps = (route: any) => ({
  authkey: route.query.authkey,
  authhead: route.query.authhead,
  authbase: route.query.authbase,
  registryIdentity: route.query.registryIdentity,
});

const registryNftsRoutesProps = (route: any) => ({
  authkey: route.query.authkey,
  authhead: route.query.authhead,
  authbase: route.query.authbase,
  registryIdentity: route.query.registryIdentity,
  targetNftsStatusFilter: route.query.nftsStatusFilter,
  timestamp: route.query.timestamp,
  contentHash: route.query.contentHash,
  category: route.query.category,
});

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      { path: '', component: () => import('pages/IndexPage.vue') },
      {
        path: '/registry',
        component: () => import('layouts/RegistryLayout.vue'),
        children: [
          {
            name: 'view-registry',
            path: 'view',
            component: () => import('pages/registry/ViewRegistry.vue'),
            props: registryNftsRoutesProps,
          },
          {
            name: 'edit-registry',
            path: 'edit',
            component: () => import('pages/registry/EditRegistry.vue'),
            props: registryRoutesProps,
          },
          {
            name: 'view-identity-snapshot',
            path: 'identity-snapshot/view',
            component: () => import('pages/registry/ViewIdentitySnapshot.vue'),
            props: registryRoutesProps,
          },
          {
            name: 'edit-identity-snapshot',
            path: 'identity-snapshot/edit',
            component: () => import('pages/registry/EditIdentitySnapshot.vue'),
            props: registryRoutesProps,
          },
          {
            name: 'view-identity-snapshot-nfts',
            path: 'identity-snapshot/nfts/view',
            component: () => import('pages/registry/ViewNftCategory.vue'),
            props: registryNftsRoutesProps,
          },
          {
            name: 'edit-identity-snapshot-nfts',
            path: 'identity-snapshot/nfts/edit',
            component: () => import('pages/registry/EditNftCategory.vue'),
            props: registryNftsRoutesProps,
          },
          {
            name: 'add-nft',
            path: 'identity-snapshot/nfts/add',
            component: () => import('pages/registry/AddNft.vue'),
            props: (route) => ({
              lastKnownType: route.query.lastKnownType,
              collectionType: route.query.collectionType,
              tokenSymbol: route.query.tokenSymbol,
            }),
          },
          {
            name: 'view-nft',
            path: 'identity-snapshot/nfts/:type/view',
            component: () => import('pages/registry/ViewNft.vue'),
            props: registryNftsRoutesProps,
          },
          {
            name: 'edit-nft',
            path: 'identity-snapshot/nfts/:type/edit',
            component: () => import('pages/registry/EditNft.vue'),
            props: registryNftsRoutesProps,
          },
          
          {
            name: 'view-authhead',
            path: 'authhead/view',
            component: () => import('pages/registry/ViewAuthhead.vue'),
            props: registryRoutesProps,
          },
        ],
      },
    ],
  },
  {
    path: '/authguard',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      {
        name: 'create-authkey',
        path: 'authkeys/create',
        component: () => import('pages/authguard/CreateAuthkeyPage.vue'),
      },
      {
        name: 'import-authhead',
        path: 'authheads/import',
        component: () => import('pages/authguard/ImportAuthheadPage.vue'),
      },
      {
        name: 'authkeys',
        path: 'authkeys',
        component: () => import('pages/authguard/AuthkeysPage.vue'),
      },
      {
        name: 'authguards',
        path: 'authguards',
        component: () => import('pages/AuthguardsPage.vue'),
      },
      {
        name: 'view-authguard',
        path: ':authkeyCategory',
        component: () => import('pages/authguard/AuthguardPage.vue'),
      },
    ],
  },

  {
    path: '/token',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      {
        name: 'nft-collections',
        path: 'nft-collections',
        component: () => import('pages/token/NftCollectionsPage.vue'),
      },
      {
        name: 'nft-collection-detail',
        path: 'nft-collections/:category',
        component: () => import('pages/NftCollectionPage.vue'),
      },
      {
        name: 'create-token',
        path: 'create',
        component: () => import('pages/token/CreateTokenPage.vue'),
      },
      {
        name: 'nfts',
        path: ':category/nfts',
        component: () => import('pages/NftCategoryPage.vue'),
      },
      {
        name: 'nft-detail',
        path: ':category/nft',
        component: () => import('pages/token/NftPage.vue'),
      },
      {
        name: 'nft-collection-mint',
        path: ':category/mint',
        component: () => import('pages/MintNftPage.vue'),
      },
      {
        name: 'cashpass-buy',
        path: ':category/tickets',
        component: () => import('pages/cashpass/BuyTicketPage.vue'),
      },
      {
        name: 'token-explorer',
        // Without a category the explorer shows its search view; `explorer/<category>` loads it.
        path: 'explorer/:category?',
        component: () => import('pages/TokenExplorerPage.vue'),
        // Keep profile links shared before the explorer rename working.
        alias: '/token/:category/profile',
      },
    ],
  },
  // CashPass event tickets are on by default (see settings.ts); the paths disappear when disabled.
  ...(settings.cashpass.enabled
    ? [{
        path: '/cashpass',
        component: () => import('layouts/MainLayout.vue'),
        children: [
          {
            name: 'cashpass-create-event',
            path: 'create',
            component: () => import('pages/cashpass/CreateEventPage.vue'),
          },
        ],
      } as RouteRecordRaw]
    : []),
  // Cauldron DeFi is a build-time opt-in: without the flag these paths fall through to the 404 route.
  ...(settings.cauldron.enabled
    ? [{
        path: '/cauldron',
        component: () => import('layouts/MainLayout.vue'),
        children: [
          {
            name: 'cauldron-liquidity-pools',
            path: 'liquidity',
            component: () => import('pages/cauldron/LiquidityPoolsPage.vue'),
          },
          {
            name: 'cauldron-add-liquidity',
            path: 'liquidity/:category/add',
            component: () => import('pages/cauldron/AddLiquidityPage.vue'),
            props: true,
          },
        ],
      } as RouteRecordRaw]
    : []),
  // {
  //   path: '/registry/:registryIdentity',
  //   component: () => import('layouts/MainLayout.vue'),
  //   children: [
  //     {
  //       name: 'view-identity-snapshot',
  //       path: '/identity-snapshot/view',
  //       component: () => import('pages/registry/ViewIdentitySnapshot.vue'),
  //     },
  //     {
  //       name: 'edit-identity-snapshot',
  //       path: '/identity-snapshot/edit',
  //       component: () => import('pages/registry/EditIdentitySnapshot.vue'),
  //     },
  //     {
  //       name: 'view-identity-snapshot-nfts',
  //       path: '/identity-snapshot/nfts/view',
  //       component: () => import('pages/registry/ViewNftCategory.vue'),
  //     },
  //     {
  //       name: 'edit-identity-snapshot-nfts',
  //       path: '/identity-snapshot/nfts/edit',
  //       component: () => import('pages/registry/EditNftCategory.vue'),
  //     },
  //     {
  //       name: 'view-nft',
  //       path: '/identity-snapshot/nfts/:type/view',
  //       component: () => import('pages/registry/ViewNft.vue'),
  //     },
  //     {
  //       name: 'edit-nft',
  //       path: '/identity-snapshot/nfts/:type/edit',
  //       component: () => import('pages/registry/EditNft.vue'),
  //     }
  //   ]
  // },
  {
    path: '/authhead',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      {
        name: 'authhead-mint-nft',
        path: ':category/mint',
        component: () => import('pages/MintNftPage.vue'),
      },
      {
        name: 'authhead-nft-collection',
        path: ':category/nft-collection',
        component: () => import('pages/NftCollectionPage.vue'),
      },
    ],
  },
  {
    path: '/dashboard',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      {
        name: 'dashboard',
        path: '',
        component: () => import('pages/DashboardPage.vue'),
      },
      {
        name: 'managed-tokens',
        path: 'managed-tokens',
        component: () => import('pages/ManagedTokensPage.vue'),
      },
      {
        name: 'collected-tokens',
        path: 'collected-tokens',
        component: () => import('pages/CollectedTokensPage.vue'),
      },
      {
        name: 'activities',
        path: 'activities',
        component: () => import('pages/ActivitiesPage.vue'),
      },
    ],
  },
  {
    path: '/wizard-connect',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      {
        name: 'wizard-connect',
        path: '',
        component: () => import('pages/wizard-connect/ConnectPage.vue'),
      },
      {
        name: 'wizard-connect-requests',
        path: 'requests',
        component: () => import('pages/wizard-connect/RequestsPage.vue'),
      }
    ],
  },
  {
    path: '/airdrop',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      {
        name: 'airdrop-opt-in',
        path: 'opt-in',
        component: () => import('pages/AirdopBeaconOptInPage.vue'),
      },
      {
        name: 'airdrop-selection',
        path: 'select',
        component: () => import('pages/AirdropSelectionPage.vue'),
      },
      {
        name: 'airdrop-issue',
        path: 'issue',
        component: () => import('pages/AirdropPage.vue'),
      },
    ],
  },

  {
    path: '/admin',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      {
        name: 'admin',
        path: '',
        component: () => import('pages/AdminPage.vue'),
      }
    ],
  },

  {
    path: '/help',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      {
        path: '',
        component: () => import('layouts/HelpLayout.vue'),
        children: [
          { path: '', redirect: { name: 'help-introduction' } },
          {
            name: 'help-introduction',
            path: 'introduction',
            component: () => import('pages/help/IntroductionPage.vue'),
          },
          {
            name: 'help-connecting-wallet',
            path: 'connecting-wallet',
            component: () => import('pages/help/ConnectingWalletPage.vue'),
          },
          {
            name: 'help-creating-token',
            path: 'creating-token',
            component: () => import('pages/help/CreatingTokenPage.vue'),
          },
          {
            name: 'help-token-management',
            path: 'token-management',
            component: () => import('pages/help/TokenManagementPage.vue'),
          },
          {
            name: 'help-authguard',
            path: 'authguard',
            component: () => import('pages/help/AuthguardPage.vue'),
          },
          {
            name: 'help-airdrop-tool',
            path: 'airdrop-tool',
            component: () => import('pages/help/AirdropToolPage.vue'),
          },
        ],
      },
    ],
  },

  // Always leave this as last one,
  // but you can also remove it
  {
    path: '/:catchAll(.*)*',
    component: () => import('pages/ErrorNotFound.vue'),
  },
];

export default routes;
