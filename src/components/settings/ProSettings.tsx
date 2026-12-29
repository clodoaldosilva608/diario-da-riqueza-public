'use client';

/**
 * ProSettings — estado do plano, teste gratuito de 14 dias e ativação
 * por e-mail da compra + código do pedido. Sem conta de usuário.
 * O grátis mantém o núcleo completo; o PRO adiciona sync automático
 * contínuo e backup cifrado com versões restauráveis.
 */

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Crown, KeyRound, Loader2, Sparkles } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  activateWithPurchase, currentProStatus, onProChanged,
  revalidateProIfStale, startTrial,
} from '@/lib/pro-client';
import type { ProStatus } from '@/lib/pro';

const PLAN_LABEL: Record<string, string> = {
  pro_mensal: 'PRO Mensal',
  pro_anual: 'PRO Anual',
  mestre: 'Mestre Vitalício',
};

export function ProSettings() {
  const [status, setStatus] = useState<ProStatus>({ kind: 'free' });
  const [busy, setBusy] = useState<'' | 'trial' | 'activate'>('');
  const [email, setEmail] = useState('');
  const [orderId, setOrderId] = useState('');
  const [showActivate, setShowActivate] = useState(false);

  useEffect(() => {
    const refresh = () => setStatus(currentProStatus());
    refresh();
    void revalidateProIfStale().then(refresh);
    return onProChanged(refresh);
  }, []);

  async function handleTrial() {
    setBusy('trial');
    try {
      await startTrial();
      toast.success('Teste PRO de 14 dias ativado — sem cartão, sem compromisso. 🎉');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível ativar o teste.');
    } finally {
      setBusy('');
    }
  }

  async function handleActivate() {
    if (!email.includes('@') || !orderId.trim()) {
      toast.error('Informe o e-mail da compra e o código do pedido.');
      return;
    }
    setBusy('activate');
    try {
      await activateWithPurchase(email.trim(), orderId.trim());
      toast.success('PRO ativado neste aparelho! 👑');
      setShowActivate(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Não foi possível ativar.');
    } finally {
      setBusy('');
    }
  }

  const active = status.kind === 'trial' || status.kind === 'pro';

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Crown className="h-4 w-4 text-gold" /> Plano
          <Badge
            variant="outline"
            className={`ml-auto text-[10px] ${active ? 'border-gold/50 text-gold' : ''}`}
          >
            {status.kind === 'pro'
              ? PLAN_LABEL[status.plan]?.toUpperCase()
              : status.kind === 'trial'
                ? `TESTE PRO · ${status.daysLeft} ${status.daysLeft === 1 ? 'DIA' : 'DIAS'}`
                : 'GRÁTIS'}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {status.kind === 'pro' && (
          <p className="text-sm text-muted-foreground">
            Você está no <strong className="text-foreground">{PLAN_LABEL[status.plan]}</strong>
            {status.expiresAt
              ? <> até {new Date(status.expiresAt).toLocaleDateString('pt-BR')} ({status.daysLeft} dias restantes).</>
              : <> — acesso vitalício, sem renovação.</>}{' '}
            Sync automático e backup versionado liberados abaixo, na sincronização.
          </p>
        )}
        {status.kind === 'trial' && (
          <p className="text-sm text-muted-foreground">
            Teste gratuito do PRO ativo: <strong className="text-foreground">
            {status.daysLeft} {status.daysLeft === 1 ? 'dia restante' : 'dias restantes'}</strong>{' '}
            (até {new Date(status.expiresAt).toLocaleDateString('pt-BR')}). Depois, o
            plano grátis continua com o núcleo completo — nenhum dado é apagado.
          </p>
        )}
        {(status.kind === 'free' || status.kind === 'expired') && (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              O plano grátis tem o núcleo completo: lançar, metas, orçamento,
              diário e exportação dos seus dados sempre liberada. O{' '}
              <strong className="text-foreground">PRO</strong> adiciona sincronização
              automática contínua entre aparelhos e backup cifrado com versões
              restauráveis.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                className="bg-gold text-black hover:bg-gold-light"
                onClick={handleTrial}
                disabled={busy === 'trial'}
              >
                {busy === 'trial'
                  ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  : <Sparkles className="mr-1.5 h-4 w-4" />}
                Testar o PRO por 14 dias grátis
              </Button>
              <Button variant="outline" asChild>
                <a href="/planos">Ver planos e preços</a>
              </Button>
              <Button variant="ghost" onClick={() => setShowActivate((v) => !v)}>
                <KeyRound className="mr-1.5 h-4 w-4" /> Já comprei — ativar
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Teste sem cartão e sem cobrança automática: quando acabar, você
              volta ao grátis com todos os seus dados.
            </p>
          </>
        )}

        {showActivate && !active && (
          <div className="space-y-3 rounded-xl border border-gold/30 p-4">
            <div className="space-y-1.5">
              <Label htmlFor="pro-email">E-mail da compra</Label>
              <Input
                id="pro-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@email.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pro-order">Código do pedido</Label>
              <Input
                id="pro-order"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                placeholder="Está no e-mail de confirmação da Cakto"
              />
            </div>
            <Button
              className="w-full bg-gold text-black hover:bg-gold-light"
              onClick={handleActivate}
              disabled={busy === 'activate'}
            >
              {busy === 'activate' && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              Ativar PRO neste aparelho
            </Button>
            <p className="text-[11px] text-muted-foreground">
              A mesma compra ativa em até 3 aparelhos. Perdeu o código? Ele está
              no e-mail de confirmação da Cakto — a ativação funciona como
              recuperação, sem conta e sem senha nova.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
