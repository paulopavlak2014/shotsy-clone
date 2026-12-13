import { useEffect, useState } from 'react';
import { View, Text, ScrollView, TextInput, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { Card, Button, Input, Badge, ScreenHeader, AppAlert } from '@/components/ui';
import { formatDate } from '@/utils/format';
import { themed, useTheme } from '@/theme';

interface User {
  id: string;
  email: string;
  name: string;
  created_at: number;
  last_active: number;
  injections_count: number;
  subscription: 'free' | 'pro' | 'trial';
  status: 'active' | 'inactive' | 'banned';
}

export default function AdminUsers() {
  useTheme(); // assina mudanças de tema — as cores vêm de themed()

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/admin/api/users?page=${page}&search=${encodeURIComponent(search)}`, { credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        setUsers(data.users);
        setTotal(data.total);
        setTotalPages(Math.ceil(data.total / 20));
      }
    } catch (e) {
      AppAlert.alert('Erro', 'Não foi possível carregar usuários');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchUsers(); }, [page, search]);

  const filteredUsers = users;

  if (loading && users.length === 0) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color="#16a34a" />
        <Text style={styles.loadingText}>Carregando usuários...</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <ScreenHeader
        title={<>Usuários</>}
        subtitle={<>{total} usuários cadastrados</>}
      />

      <Card style={styles.searchCard}>
        <Input
          placeholder="Buscar por email, nome ou ID..."
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={() => setPage(1)}
          leftIcon="🔍"
          style={styles.searchInput}
        />
      </Card>

      {filteredUsers.length === 0 ? (
        <Card style={styles.empty}>
          <Text style={styles.emptyText}>Nenhum usuário encontrado</Text>
          <Text style={styles.emptySub}>Tente ajustar a busca</Text>
        </Card>
      ) : (
        <View style={styles.list}>
          {filteredUsers.map(user => (
            <Card key={user.id} style={styles.userCard}>
              <View style={styles.userHeader}>
                <View style={styles.userInfo}>
                  <Text style={styles.userName}>{user.name || 'Sem nome'}</Text>
                  <Text style={styles.userEmail}>{user.email}</Text>
                </View>
                <View style={styles.userBadges}>
                  <Badge variant={user.subscription === 'pro' ? 'success' : user.subscription === 'trial' ? 'warning' : 'default'}>
                    {user.subscription}
                  </Badge>
                  <Badge variant={user.status === 'active' ? 'success' : user.status === 'banned' ? 'danger' : 'default'}>
                    {user.status}
                  </Badge>
                </View>
              </View>
              <View style={styles.userStats}>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{user.injections_count}</Text>
                  <Text style={styles.statLabel}>Injeções</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{formatDate(user.created_at)}</Text>
                  <Text style={styles.statLabel}>Cadastro</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{formatDate(user.last_active, true)}</Text>
                  <Text style={styles.statLabel}>Última atividade</Text>
                </View>
              </View>
              <View style={styles.userActions}>
                <Button variant="outline" size="small" onPress={() => AppAlert.alert('Ação', `Editar usuário ${user.id}`)}>
                  Editar
                </Button>
                <Button variant="outline" size="small" onPress={() => AppAlert.alert('Ação', `Ver detalhes de ${user.id}`)}>
                  Detalhes
                </Button>
                <Button variant={user.status === 'banned' ? 'outline' : 'destructive'} size="small"
                  onPress={() => AppAlert.alert('Confirmar', user.status === 'banned' ? 'Desbanir?' : 'Banir usuário?')}>
                  {user.status === 'banned' ? 'Desbanir' : 'Banir'}
                </Button>
              </View>
            </Card>
          ))}
        </View>
      )}

      {totalPages > 1 && (
        <View style={styles.pagination}>
          <Button variant="outline" disabled={page === 1} onPress={() => setPage(p => p - 1)}>Anterior</Button>
          <Text style={styles.pageInfo}>Página {page} de {totalPages}</Text>
          <Button variant="outline" disabled={page === totalPages} onPress={() => setPage(p => p + 1)}>Próxima</Button>
        </View>
      )}
    </ScrollView>
  );
}

const styles = themed({
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#fafafa' },
  loadingText: { marginTop: 16, color: '#71717a' },
  scroll: { flex: 1, backgroundColor: '#fafafa' },
  content: { padding: 20, paddingBottom: 40 },
  header: { marginBottom: 24 },
  pageTitle: { fontSize: 28, fontWeight: '700', color: '#18181b' },
  pageSubtitle: { fontSize: 16, color: '#71717a', marginTop: 4 },
  searchCard: { marginBottom: 16 },
  searchInput: { maxWidth: 400 },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { fontSize: 16, fontWeight: '600', color: '#3f3f46' },
  emptySub: { fontSize: 14, color: '#71717a', marginTop: 4 },
  list: { gap: 12 },
  userCard: { padding: 16 },
  userHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  userInfo: { flex: 1 },
  userName: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  userEmail: { fontSize: 14, color: '#71717a', marginTop: 2 },
  userBadges: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  userStats: { flexDirection: 'row', gap: 24, marginBottom: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#e4e4e7' },
  stat: { flex: 1 },
  statValue: { fontSize: 16, fontWeight: '600', color: '#18181b' },
  statLabel: { fontSize: 12, color: '#71717a', marginTop: 2 },
  userActions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  pagination: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16, marginTop: 24 },
  pageInfo: { fontSize: 14, color: '#71717a' },
});