<template>
  <div class="auth-box">
    <template v-if="mode === 'local'">
      <span class="auth-pill local" title="No Supabase credentials — data stays in this browser">
        Local mode
      </span>
    </template>
    <template v-else-if="!user">
      <button class="btn-primary" @click="signInWithGoogle">Sign in with Google</button>
    </template>
    <template v-else>
      <span class="auth-pill" :class="role || 'viewer'" :title="roleTitle">
        {{ role === 'editor' ? 'Editor' : 'Viewer' }}
      </span>
      <span class="auth-email">{{ user.email }}</span>
      <button class="btn-ghost" @click="signOut">Sign out</button>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useAuth } from './useAuth'

const { user, role, mode, signInWithGoogle, signOut } = useAuth()

const roleTitle = computed(() =>
  role.value === 'editor'
    ? 'You can edit the tree'
    : 'Read-only — ask an editor for access'
)
</script>

<style scoped>
.auth-box {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}
.auth-email {
  font-size: 12px;
  color: var(--muted);
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.auth-pill {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.6px;
  text-transform: uppercase;
  padding: 4px 10px;
  border-radius: 20px;
  border: 1px solid var(--line);
}
.auth-pill.editor {
  color: var(--amber);
  border-color: rgba(245, 165, 36, 0.5);
  background: rgba(245, 165, 36, 0.1);
}
.auth-pill.viewer {
  color: var(--ink2);
  background: var(--card);
}
.auth-pill.local {
  color: var(--ink2);
  border-style: dashed;
}
.btn-primary {
  background: linear-gradient(180deg, var(--amber-soft), var(--amber));
  border: none;
  color: #241503;
  padding: 8px 15px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}
.btn-ghost {
  background: transparent;
  border: 1px solid var(--line);
  color: var(--ink2);
  padding: 8px 15px;
  border-radius: 8px;
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
}
.btn-ghost:hover {
  background: var(--card);
  color: var(--ink);
}
</style>
