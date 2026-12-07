<template>
  <q-list padding class="help-nav-list">
    <q-item
      v-for="topic in topics"
      :key="topic.name"
      :to="{ name: topic.name }"
      clickable
      v-ripple
      exact
      active-class="help-nav-active"
      class="help-nav-item rounded-borders"
    >
      <q-item-section avatar class="help-nav-icon">
        <q-icon :name="topic.icon" size="22px" />
      </q-item-section>
      <q-item-section>
        <q-item-label class="text-body2 text-weight-medium">
          {{ $t(topic.labelKey) }}
        </q-item-label>
      </q-item-section>
    </q-item>
  </q-list>
</template>

<script setup lang="ts">
const topics = [
  {
    name: 'help-introduction',
    labelKey: 'help.nav.introduction',
    icon: 'menu_book',
  },
  {
    name: 'help-connecting-wallet',
    labelKey: 'help.nav.connectingWallet',
    icon: 'account_balance_wallet',
  },
  {
    name: 'help-creating-token',
    labelKey: 'help.nav.creatingToken',
    icon: 'add_circle_outline',
  },
  {
    name: 'help-token-management',
    labelKey: 'help.nav.tokenManagement',
    icon: 'tune',
  },
  {
    name: 'help-authguard',
    labelKey: 'help.nav.authguard',
    icon: 'mdi-shield-account-outline',
  },
  {
    name: 'help-airdrop-tool',
    labelKey: 'help.nav.airdropTool',
    icon: 'mdi-parachute',
  },
];
</script>

<style scoped>
.help-nav-item {
  color: rgba(255, 255, 255, 0.6);
  border-radius: 10px;
  margin-bottom: 4px;
  transition: color 0.2s ease, background-color 0.2s ease;
}

.help-nav-item:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.05);
}

.help-nav-active {
  color: #fff !important;
  background: rgba(255, 255, 255, 0.08) !important;
}

.help-nav-icon {
  min-width: 40px;
}
</style>
