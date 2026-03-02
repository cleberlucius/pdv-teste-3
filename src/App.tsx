/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from "react";
import { Beer, ShoppingCart, Plus, Minus, Trash2, CheckCircle2, Wallet, CreditCard, Banknote, User, Tag, Gift, Printer, X, Search, ChevronRight, Settings, RotateCcw, BarChart3, PieChart as PieChartIcon, FileText, LogOut } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { printTickets, PrintTicketData } from "./utils/printer";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

interface Product {
  id: number;
  name: string;
  price: number;
  category: string;
}

interface CartItem extends Product {
  quantity: number;
}

interface Session {
  id: number;
  initial_cash: number;
  status: "active" | "closed";
}

interface Tab {
  id: number;
  customer_name: string;
  created_at: string;
  status: "open" | "closed";
  payment_method?: string;
  final_total?: number;
}

const FIXED_FLAVORS = ["Pilsen", "IPA", "Vinho", "Black Jack", "Manga", "Morango", "Maracuja", "Goiaba"];

interface FlavorConfig {
  name: string;
  price: number | string;
}

type PaymentMethod = "Débito" | "Crédito" | "Pix" | "Dinheiro" | "Cortesia" | "Conta" | "Desconto" | "Estorno Máquina";

export default function App() {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [view, setView] = useState<"opening" | "pos" | "tabs" | "refund" | "report">("opening");
  const [loading, setLoading] = useState(true);
  
  // Opening State
  const [initialCash, setInitialCash] = useState<string>("");
  const [selectedFlavors, setSelectedFlavors] = useState<FlavorConfig[]>([]);
  const [seasonalFlavor, setSeasonalFlavor] = useState("");

  // POS State
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Pix");
  const [amountReceived, setAmountReceived] = useState<string>("");
  const [discountTotal, setDiscountTotal] = useState<string>("");
  const [customerName, setCustomerName] = useState<string>("");
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [selectedTab, setSelectedTab] = useState<Tab | null>(null);
  const [tabItems, setTabItems] = useState<any[]>([]);

  // Refund State
  const [refundSearchCode, setRefundSearchCode] = useState("");
  const [foundOrder, setFoundOrder] = useState<any>(null);
  const [refundItemsSelection, setRefundItemsSelection] = useState<Record<number, number>>({});
  const [refundPaymentMethod, setRefundPaymentMethod] = useState<PaymentMethod>("Dinheiro");

  // Report State
  const [reportData, setReportData] = useState<any>(null);
  const [isClosingSession, setIsClosingSession] = useState(false);

  useEffect(() => {
    checkSession();
  }, []);

  useEffect(() => {
    if (view === "tabs" || view === "pos") {
      fetchTabs();
    }
    if (view === "report") {
      fetchReport(session?.id || 0);
    }

    // Auto-refresh interval for monitoring
    const interval = setInterval(() => {
      if (view === "pos") fetchTabs();
      if (view === "report") fetchReport(session?.id || 0);
    }, 10000); // Refresh every 10 seconds

    return () => clearInterval(interval);
  }, [view, session]);

  const formatCurrency = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (!digits) return "";
    const amount = parseInt(digits) / 100;
    return amount.toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const parseCurrency = (value: string) => {
    if (typeof value !== 'string') return value;
    return parseFloat(value.replace(/\./g, "").replace(",", ".")) || 0;
  };

  const checkSession = async () => {
    try {
      const res = await fetch("/api/session/active");
      const data = await res.json();
      if (data) {
        setSession(data);
        setView("pos");
        fetchProducts();
      } else {
        setView("opening");
      }
    } catch (err) {
      console.error("Failed to check session", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchProducts = async () => {
    try {
      const res = await fetch("/api/products");
      const data = await res.json();
      setProducts(data);
    } catch (err) {
      console.error("Failed to fetch products", err);
    }
  };

  const fetchTabs = async () => {
    try {
      const res = await fetch("/api/tabs");
      const data = await res.json();
      setTabs(data);
    } catch (err) {
      console.error("Failed to fetch tabs", err);
    }
  };

  const fetchTabItems = async (tabId: number) => {
    try {
      const res = await fetch(`/api/tabs/${tabId}/items`);
      const data = await res.json();
      setTabItems(data);
    } catch (err) {
      console.error("Failed to fetch tab items", err);
    }
  };

  const toggleFlavor = (flavorName: string) => {
    setSelectedFlavors(prev => {
      const exists = prev.find(f => f.name === flavorName);
      if (exists) {
        return prev.filter(f => f.name !== flavorName);
      } else {
        return [...prev, { name: flavorName, price: "" }];
      }
    });
  };

  const updateFlavorPrice = (name: string, value: string) => {
    const formatted = formatCurrency(value);
    setSelectedFlavors(prev => prev.map(f => 
      f.name === name ? { ...f, price: formatted } : f
    ));
  };

  const addSeasonalFlavor = () => {
    if (seasonalFlavor && !selectedFlavors.find(f => f.name === seasonalFlavor)) {
      setSelectedFlavors(prev => [...prev, { name: seasonalFlavor, price: "" }]);
      setSeasonalFlavor("");
    }
  };

  const openEvent = async () => {
    if (selectedFlavors.length === 0) {
      alert("Selecione pelo menos um sabor para o cardápio.");
      return;
    }

    try {
      const res = await fetch("/api/session/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          initial_cash: parseCurrency(initialCash),
          flavors: selectedFlavors.map(f => ({
            name: f.name,
            price: parseCurrency(f.price.toString())
          }))
        }),
      });
      if (res.ok) {
        checkSession();
      } else {
        const error = await res.json();
        alert("Erro ao abrir evento: " + (error.error || "Erro desconhecido"));
      }
    } catch (err) {
      console.error("Failed to open event", err);
      alert("Falha na conexão com o servidor.");
    }
  };

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const updateCartQuantity = (id: number, delta: number) => {
    setCart((prev) => {
      return prev.map((item) => {
        if (item.id === id) {
          const newQty = Math.max(0, item.quantity + delta);
          return { ...item, quantity: newQty };
        }
        return item;
      }).filter(item => item.quantity > 0);
    });
  };

  const removeFromCart = (id: number) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const finalizeSale = async () => {
    if (cart.length === 0) return;
    
    const originalTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    let finalTotal = originalTotal;
    let discountAmount = 0;
    let isCourtesy = false;

    if (paymentMethod === "Cortesia") {
      finalTotal = 0;
      isCourtesy = true;
    } else if (paymentMethod === "Desconto") {
      finalTotal = parseCurrency(discountTotal);
      discountAmount = originalTotal - finalTotal;
    }

    if (paymentMethod === "Conta") {
      if (!customerName) {
        alert("Informe o nome do cliente para a conta.");
        return;
      }
      
      // Check for existing tab with same name (prevent duplicates only for OPEN tabs)
      const existingTab = tabs.find(t => t.status === "open" && t.customer_name.toLowerCase() === customerName.trim().toLowerCase());
      if (existingTab) {
        alert("conta ja aberta tente outro nome");
        return;
      }

      try {
        const res = await fetch("/api/tabs/add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customer_name: customerName.trim(),
            items: cart.map(item => ({
              product_id: item.id,
              quantity: item.quantity,
              price: item.price
            }))
          }),
        });
        if (res.ok) {
          setCart([]);
          setCustomerName("");
          fetchTabs();
          alert("Conta aberta e itens adicionados!");
        }
        return;
      } catch (err) {
        console.error("Failed to add to tab", err);
        return;
      }
    }

    const received = parseCurrency(amountReceived);
    const change = Math.max(0, received - finalTotal);

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          total: finalTotal,
          payment_method: paymentMethod,
          discount_amount: discountAmount,
          amount_received: received,
          change_amount: change,
          is_courtesy: isCourtesy,
          items: cart.map(item => ({
            product_id: item.id,
            quantity: item.quantity,
            price: item.price
          }))
        }),
      });
      
      if (res.ok) {
        const data = await res.json();
        const orderId = data.orderId;
        const orderCode = data.orderCode;
        
        // Prepare tickets for printing
        const tickets: PrintTicketData[] = [];
        const timestamp = new Date().toLocaleString();
        
        cart.forEach(item => {
          for (let i = 0; i < item.quantity; i++) {
            tickets.push({
              flavor: item.name,
              orderId: orderCode || orderId,
              paymentMethod: paymentMethod,
              timestamp: timestamp
            });
          }
        });

        if (tickets.length > 0) {
          printTickets(tickets);
        }

        setCart([]);
        setAmountReceived("");
        setDiscountTotal("");
        fetchTabs();
        alert("Venda finalizada! Fichas geradas.");
      }
    } catch (err) {
      console.error("Checkout failed", err);
    }
  };

  const closeTab = async (tab: Tab) => {
    const originalTotal = tabItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
    let finalTotal = originalTotal;
    let discountAmount = 0;

    if (paymentMethod === "Cortesia") {
      finalTotal = 0;
    } else if (paymentMethod === "Desconto") {
      finalTotal = parseCurrency(discountTotal);
      discountAmount = originalTotal - finalTotal;
    }

    const received = parseCurrency(amountReceived);
    const change = Math.max(0, received - finalTotal);
    
    try {
      const res = await fetch("/api/tabs/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tab_id: tab.id,
          payment_method: paymentMethod,
          total: finalTotal,
          discount_amount: discountAmount,
          amount_received: received,
          change_amount: change
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const orderId = data.orderId;
        const orderCode = data.orderCode;

        // Prepare tickets for printing
        const tickets: PrintTicketData[] = [];
        const timestamp = new Date().toLocaleString();
        
        tabItems.forEach(item => {
          for (let i = 0; i < item.quantity; i++) {
            tickets.push({
              flavor: item.name,
              orderId: orderCode || orderId,
              paymentMethod: paymentMethod,
              timestamp: timestamp
            });
          }
        });

        if (tickets.length > 0) {
          printTickets(tickets);
        }

        setSelectedTab(null);
        setAmountReceived("");
        setDiscountTotal("");
        fetchTabs();
        setView("pos");
        alert("Conta encerrada e fichas geradas!");
      } else {
        const error = await res.json();
        alert("Erro ao encerrar conta: " + (error.error || "Erro desconhecido"));
      }
    } catch (err) {
      console.error("Failed to close tab", err);
      alert("Falha na conexão com o servidor.");
    }
  };

  const handleTabClick = async (tab: Tab) => {
    if (cart.length > 0) {
      // Add cart to existing tab
      try {
        const res = await fetch("/api/tabs/add", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customer_name: tab.customer_name,
            items: cart.map(item => ({
              product_id: item.id,
              quantity: item.quantity,
              price: item.price
            }))
          }),
        });
        if (res.ok) {
          setCart([]);
          fetchTabs();
          alert(`Itens adicionados à conta de ${tab.customer_name}!`);
        }
      } catch (err) {
        console.error("Failed to add to tab", err);
      }
    } else {
      // Open tab management
      setSelectedTab(tab);
      fetchTabItems(tab.id);
      setView("tabs");
    }
  };

  const searchOrderForRefund = async () => {
    if (!refundSearchCode) return;
    try {
      const res = await fetch(`/api/orders/search/${refundSearchCode}`);
      if (res.ok) {
        const data = await res.json();
        setFoundOrder(data);
        // Initialize selection with 0 for all items
        const initialSelection: Record<number, number> = {};
        data.items.forEach((item: any) => {
          initialSelection[item.product_id] = 0;
        });
        setRefundItemsSelection(initialSelection);
      } else {
        alert("Venda não encontrada.");
        setFoundOrder(null);
      }
    } catch (err) {
      console.error("Search failed", err);
    }
  };

  const toggleRefundItem = (productId: number, maxQty: number) => {
    setRefundItemsSelection(prev => ({
      ...prev,
      [productId]: prev[productId] === maxQty ? 0 : maxQty
    }));
  };

  const updateRefundQty = (productId: number, delta: number, maxQty: number) => {
    setRefundItemsSelection(prev => ({
      ...prev,
      [productId]: Math.min(maxQty, Math.max(0, (prev[productId] || 0) + delta))
    }));
  };

  const processRefund = async () => {
    if (!foundOrder) return;
    
    const itemsToRefund = Object.entries(refundItemsSelection)
      .filter(([_, qty]) => (qty as number) > 0)
      .map(([productId, qty]) => {
        const item = foundOrder.items.find((i: any) => i.product_id === Number(productId));
        return {
          product_id: Number(productId),
          quantity: qty,
          price: item.price
        };
      });

    if (itemsToRefund.length === 0) {
      alert("Selecione pelo menos um item para estornar.");
      return;
    }

    const refundAmount = itemsToRefund.reduce((sum: number, item: any) => sum + item.price * item.quantity, 0);

    try {
      const res = await fetch("/api/refunds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          order_id: foundOrder.id,
          amount: refundAmount,
          payment_method: refundPaymentMethod,
          items: itemsToRefund
        }),
      });

      if (res.ok) {
        alert("Estorno realizado com sucesso!");
        setFoundOrder(null);
        setRefundSearchCode("");
        setRefundItemsSelection({});
        setView("pos");
      } else {
        const error = await res.json();
        alert("Erro ao realizar estorno: " + error.error);
      }
    } catch (err) {
      console.error("Refund failed", err);
    }
  };

  const fetchReport = async (sessionId: number) => {
    try {
      const res = await fetch(`/api/session/report/${sessionId}`);
      if (res.ok) {
        const data = await res.json();
        setReportData(data);
      } else {
        const error = await res.json();
        console.error("Report fetch error:", error.error);
      }
    } catch (err) {
      console.error("Failed to fetch report", err);
    }
  };

  const closeSession = async () => {
    if (!session) return;
    if (!confirm("Deseja realmente encerrar o evento e fechar o caixa?")) return;

    try {
      const res = await fetch("/api/session/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: session.id }),
      });
      if (res.ok) {
        const closedSessionId = session.id;
        await fetchReport(closedSessionId);
        setSession(null);
        setView("report");
        alert("Evento encerrado com sucesso!");
      } else {
        const error = await res.json();
        alert("Erro ao encerrar evento: " + error.error);
      }
    } catch (err) {
      console.error("Failed to close session", err);
      alert("Falha na conexão ao encerrar evento.");
    }
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const changeValue = Math.max(0, parseCurrency(amountReceived) - cartTotal);

  if (loading) return <div className="min-h-screen bg-[#E4E3E0] flex items-center justify-center font-mono uppercase tracking-widest">Carregando...</div>;

  return (
    <div className="h-screen bg-[#E4E3E0] text-[#141414] font-sans overflow-hidden flex flex-col">
      {/* Navigation */}
      <nav className="border-b border-[#141414] p-4 flex justify-between items-center bg-white z-50 shadow-sm">
        <div className="flex items-center gap-2">
          <Beer className="w-8 h-8" />
          <h1 className="text-2xl font-bold tracking-tighter uppercase italic font-serif">ChoppEvent POS</h1>
        </div>
        {session && (
          <div className="flex gap-2">
            <button 
              onClick={() => setView("pos")}
              className={`px-4 py-2 uppercase text-xs font-bold tracking-widest border border-[#141414] transition-colors ${view === "pos" ? "bg-[#141414] text-white" : "hover:bg-[#141414] hover:text-white"}`}
            >
              Vendas
            </button>
            <button 
              onClick={() => setView("tabs")}
              className={`px-4 py-2 uppercase text-xs font-bold tracking-widest border border-[#141414] transition-colors ${view === "tabs" ? "bg-[#141414] text-white" : "hover:bg-[#141414] hover:text-white"}`}
            >
              Contas
            </button>
            <button 
              onClick={() => setView("refund")}
              className={`px-4 py-2 uppercase text-xs font-bold tracking-widest border border-[#141414] transition-colors ${view === "refund" ? "bg-[#141414] text-white" : "hover:bg-[#141414] hover:text-white"}`}
            >
              Estorno
            </button>
            <button 
              onClick={() => {
                if (session) fetchReport(session.id);
                setView("report");
              }}
              className={`px-4 py-2 uppercase text-xs font-bold tracking-widest border border-[#141414] transition-colors ${view === "report" ? "bg-[#141414] text-white" : "hover:bg-[#141414] hover:text-white"}`}
            >
              Relatório
            </button>
            <button 
              onClick={() => {
                setSelectedFlavors(products.map(p => ({ name: p.name, price: p.price })));
                setView("opening");
              }}
              className={`px-4 py-2 uppercase text-xs font-bold tracking-widest border border-[#141414] transition-colors ${view === "opening" ? "bg-[#141414] text-white" : "hover:bg-[#141414] hover:text-white"}`}
            >
              Configurar
            </button>
          </div>
        )}
      </nav>

      <main className="flex-1 overflow-hidden">
        {view === "opening" ? (
          <div className="h-full overflow-y-auto p-6">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-2xl mx-auto bg-white border border-[#141414] p-8 shadow-xl"
            >
              <h2 className="text-2xl font-serif italic font-bold uppercase mb-8 border-b border-[#141414] pb-4">Abertura de Evento</h2>
              
              <div className="space-y-8">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-widest mb-2 opacity-50">Dinheiro Físico no Caixa (R$)</label>
                  <input 
                    type="text"
                    placeholder="0,00"
                    value={initialCash}
                    onChange={(e) => setInitialCash(formatCurrency(e.target.value))}
                    className="w-full border border-[#141414] p-4 font-mono text-2xl focus:outline-none focus:bg-[#F5F5F5]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-widest mb-4 opacity-50">Sabores do Cardápio</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
                    {FIXED_FLAVORS.map(flavor => (
                      <button
                        key={flavor}
                        onClick={() => toggleFlavor(flavor)}
                        className={`p-3 text-xs font-bold uppercase border border-[#141414] transition-colors ${selectedFlavors.find(f => f.name === flavor) ? "bg-[#141414] text-white" : "bg-white hover:bg-[#F5F5F5]"}`}
                      >
                        {flavor}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-2 mb-8">
                    <input 
                      type="text"
                      placeholder="Sabor Sazonal..."
                      value={seasonalFlavor}
                      onChange={(e) => setSeasonalFlavor(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && addSeasonalFlavor()}
                      className="flex-1 border border-[#141414] p-3 text-sm focus:outline-none"
                    />
                    <button 
                      onClick={addSeasonalFlavor}
                      className="bg-[#141414] text-white px-6 py-3 uppercase text-xs font-bold tracking-widest"
                    >
                      Adicionar
                    </button>
                  </div>

                  {selectedFlavors.length > 0 && (
                    <div className="border-t border-[#141414] pt-6">
                      <label className="block text-xs font-bold uppercase tracking-widest mb-4 opacity-50">Configurar Preços por Sabor</label>
                      <div className="space-y-2">
                        {selectedFlavors.map((flavor) => (
                          <div key={flavor.name} className="flex items-center gap-4 bg-[#F5F5F5] p-2 border border-[#141414]">
                            <div className="flex-1 font-bold text-sm uppercase">{flavor.name}</div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono opacity-50">R$</span>
                              <input 
                                type="text"
                                placeholder="0,00"
                                value={flavor.price}
                                onChange={(e) => updateFlavorPrice(flavor.name, e.target.value)}
                                className="w-24 border border-[#141414] p-2 font-mono text-right focus:outline-none focus:bg-white"
                              />
                              <button 
                                onClick={() => toggleFlavor(flavor.name)}
                                className="p-2 text-red-500 hover:bg-red-50 transition-colors"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <button 
                  onClick={openEvent}
                  className="w-full bg-[#141414] text-white py-6 uppercase font-bold tracking-[0.3em] hover:bg-black transition-colors flex items-center justify-center gap-3 shadow-lg"
                >
                  {session ? "Atualizar Evento" : "Abrir Caixa e Iniciar Evento"}
                  <CheckCircle2 className="w-6 h-6" />
                </button>
              </div>
            </motion.div>
          </div>
        ) : view === "pos" ? (
          <div className="h-full flex">
            {/* Products & Tabs Area */}
            <div className="flex-1 p-6 overflow-y-auto bg-[#DEDDD9] flex flex-col gap-8">
              {/* Flavors Section */}
              <section>
                <h2 className="text-xs font-bold uppercase tracking-widest mb-4 opacity-50 flex items-center gap-2">
                  <Beer className="w-4 h-4" /> Sabores Disponíveis
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {products.map((product) => (
                    <motion.button
                      whileTap={{ scale: 0.95 }}
                      key={product.id}
                      onClick={() => addToCart(product)}
                      className="bg-white border-2 border-[#141414] p-4 text-left flex flex-col justify-between h-40 hover:bg-[#141414] hover:text-white transition-all shadow-[4px_4px_0px_0px_rgba(20,20,20,1)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px]"
                    >
                      <div className="font-bold leading-tight text-xl uppercase italic font-serif">{product.name}</div>
                      <div className="flex justify-between items-end">
                        <div className="font-mono text-2xl font-black">R$ {product.price.toFixed(2)}</div>
                        <Plus className="w-8 h-8" />
                      </div>
                    </motion.button>
                  ))}
                </div>
              </section>

              {/* Open Tabs Section */}
              <section className="border-t border-[#141414] pt-8">
                <h2 className="text-xs font-bold uppercase tracking-widest mb-4 opacity-50 flex items-center gap-2">
                  <User className="w-4 h-4" /> Contas Abertas (Clique para adicionar itens ou gerenciar)
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                  {tabs.filter(t => t.status === "open").map((tab) => (
                    <motion.button
                      whileTap={{ scale: 0.95 }}
                      key={tab.id}
                      onClick={() => handleTabClick(tab)}
                      className="bg-[#F5F5F5] border-2 border-[#141414] p-4 text-left flex flex-col justify-between h-32 hover:bg-[#141414] hover:text-white transition-all shadow-[4px_4px_0px_0px_rgba(20,20,20,0.5)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px]"
                    >
                      <div className="font-bold leading-tight text-lg uppercase italic font-serif truncate w-full">{tab.customer_name}</div>
                      <div className="flex justify-between items-end">
                        <div className="text-[10px] uppercase font-bold opacity-50">
                          {cart.length > 0 ? "Adicionar aqui" : "Ver Detalhes"}
                        </div>
                        <ChevronRight className="w-6 h-6" />
                      </div>
                    </motion.button>
                  ))}
                  {tabs.filter(t => t.status === "open").length === 0 && (
                    <div className="col-span-full py-12 border-2 border-dashed border-[#141414] flex flex-col items-center justify-center opacity-30 italic">
                      <User className="w-12 h-12 mb-2" />
                      <p className="text-sm uppercase font-bold tracking-widest">Nenhuma conta aberta</p>
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* Cart & Payment Area */}
            <div className="w-[450px] bg-white border-l border-[#141414] flex flex-col shadow-2xl">
              {/* Cart Summary */}
              <div className="p-4 border-b border-[#141414] bg-[#F5F5F5] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-5 h-5" />
                  <h2 className="font-bold uppercase tracking-widest text-sm">Resumo da Venda</h2>
                </div>
                <span className="font-mono text-xs opacity-50">{cart.length} itens</span>
              </div>

              <div className="flex-initial overflow-y-auto p-4 space-y-4 min-h-0">
                <AnimatePresence>
                  {cart.map((item) => (
                    <motion.div 
                      initial={{ opacity: 0, x: 20 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -20 }}
                      key={item.id} 
                      className="flex justify-between items-center bg-white border border-[#141414] p-3 shadow-[2px_2px_0px_0px_rgba(20,20,20,1)]"
                    >
                      <div className="flex-1">
                        <div className="font-bold text-sm uppercase">{item.name}</div>
                        <div className="text-xs font-mono opacity-50">R$ {item.price.toFixed(2)} / un</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => updateCartQuantity(item.id, -1)} className="p-1 border border-[#141414] hover:bg-[#F5F5F5]"><Minus className="w-4 h-4" /></button>
                        <span className="font-mono font-bold w-6 text-center">{item.quantity}</span>
                        <button onClick={() => updateCartQuantity(item.id, 1)} className="p-1 border border-[#141414] hover:bg-[#F5F5F5]"><Plus className="w-4 h-4" /></button>
                        <button onClick={() => removeFromCart(item.id)} className="ml-2 p-1 text-red-500 hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
                {cart.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center opacity-20 italic py-20">
                    <Beer className="w-16 h-16 mb-4" />
                    <p className="text-sm uppercase font-bold tracking-widest">Aguardando Pedido</p>
                  </div>
                )}
              </div>

              {/* Payment Section */}
              <div className="p-4 border-t-2 border-[#141414] bg-[#F5F5F5] space-y-4">
                <div className="grid grid-cols-4 gap-1">
                  {(["Pix", "Débito", "Crédito", "Dinheiro", "Cortesia", "Conta", "Desconto"] as PaymentMethod[]).map(m => (
                    <button 
                      key={m}
                      onClick={() => setPaymentMethod(m)}
                      className={`p-2 border border-[#141414] text-[10px] font-bold uppercase transition-all ${paymentMethod === m ? "bg-[#141414] text-white shadow-inner" : "bg-white hover:bg-[#E4E3E0]"}`}
                    >
                      {m}
                    </button>
                  ))}
                </div>

                {/* Conditional Payment Fields */}
                <AnimatePresence mode="wait">
                  {paymentMethod === "Dinheiro" && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-2 overflow-hidden">
                      <div className="flex gap-2">
                        <div className="flex-1">
                          <label className="text-[10px] font-bold uppercase opacity-50">Recebido</label>
                          <input 
                            type="text"
                            placeholder="0,00"
                            value={amountReceived}
                            onChange={(e) => setAmountReceived(formatCurrency(e.target.value))}
                            className="w-full border border-[#141414] p-2 font-mono text-xl focus:outline-none"
                          />
                        </div>
                        <div className="flex-1">
                          <label className="text-[10px] font-bold uppercase opacity-50">Troco</label>
                          <div className="w-full border border-[#141414] p-2 font-mono text-xl bg-white text-green-600 font-bold">
                            R$ {changeValue.toFixed(2)}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {paymentMethod === "Desconto" && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      <label className="text-[10px] font-bold uppercase opacity-50">Novo Valor Total</label>
                      <input 
                        type="text"
                        placeholder="0,00"
                        value={discountTotal}
                        onChange={(e) => setDiscountTotal(formatCurrency(e.target.value))}
                        className="w-full border border-[#141414] p-2 font-mono text-xl focus:outline-none"
                      />
                    </motion.div>
                  )}

                  {paymentMethod === "Conta" && (
                    <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                      <label className="text-[10px] font-bold uppercase opacity-50">Nome do Cliente</label>
                      <div className="flex gap-2">
                        <input 
                          type="text"
                          placeholder="Ex: João Silva"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="flex-1 border border-[#141414] p-2 text-sm focus:outline-none"
                        />
                        <User className="w-5 h-5 self-center opacity-30" />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="pt-2 border-t border-[#141414]">
                  <div className="flex justify-between items-end mb-4">
                    <span className="text-xs uppercase font-bold opacity-50">Total a Pagar</span>
                    <span className="text-4xl font-mono font-bold tracking-tighter">
                      R$ {paymentMethod === "Cortesia" ? "0,00" : paymentMethod === "Desconto" && discountTotal ? discountTotal : cartTotal.toFixed(2)}
                    </span>
                  </div>
                  <button 
                    disabled={cart.length === 0 || (paymentMethod === "Dinheiro" && parseCurrency(amountReceived) < cartTotal)}
                    onClick={finalizeSale}
                    className="w-full bg-[#141414] text-white py-5 uppercase font-bold tracking-[0.2em] flex items-center justify-center gap-2 disabled:opacity-30 disabled:cursor-not-allowed hover:bg-black transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,0.2)] active:shadow-none active:translate-x-[2px] active:translate-y-[2px]"
                  >
                    {paymentMethod === "Conta" ? "Salvar na Conta" : "Imprimir Fichas"}
                    <Printer className="w-6 h-6" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : view === "refund" ? (
          <div className="h-full overflow-y-auto p-6 bg-[#DEDDD9]">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="max-w-4xl mx-auto bg-white border-2 border-[#141414] p-8 shadow-[12px_12px_0px_0px_rgba(20,20,20,1)]"
            >
              <div className="flex items-center gap-3 mb-8 border-b border-[#141414] pb-4">
                <RotateCcw className="w-8 h-8" />
                <h2 className="text-3xl font-serif italic font-bold uppercase">Estorno de Venda</h2>
              </div>

              <div className="flex gap-4 mb-8">
                <div className="flex-1">
                  <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 opacity-50">Pesquisar ID da Venda (Código de 5 dígitos)</label>
                  <div className="flex gap-2">
                    <input 
                      type="text"
                      placeholder="Ex: B7X9R"
                      value={refundSearchCode}
                      onChange={(e) => setRefundSearchCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => e.key === 'Enter' && searchOrderForRefund()}
                      className="flex-1 border-2 border-[#141414] p-4 font-mono text-xl focus:outline-none focus:bg-[#F5F5F5]"
                    />
                    <button 
                      onClick={searchOrderForRefund}
                      className="bg-[#141414] text-white px-8 uppercase font-bold tracking-widest hover:bg-black transition-colors"
                    >
                      Buscar
                    </button>
                  </div>
                </div>
              </div>

              {foundOrder && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
                  <div className="grid grid-cols-2 gap-8 bg-[#F5F5F5] p-6 border border-[#141414]">
                    <div>
                      <div className="text-[10px] font-bold uppercase opacity-50 mb-1">Dados da Venda</div>
                      <div className="font-bold text-lg">ID: {foundOrder.order_code}</div>
                      <div className="text-sm opacity-70">{new Date(foundOrder.created_at).toLocaleString()}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] font-bold uppercase opacity-50 mb-1">Pagamento Original</div>
                      <div className="font-bold text-lg">{foundOrder.payment_method}</div>
                      <div className="font-mono text-xl">R$ {foundOrder.total.toFixed(2)}</div>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="font-bold uppercase tracking-widest text-sm">Itens da Venda</h3>
                      <button 
                        onClick={() => {
                          const allSelected: Record<number, number> = {};
                          foundOrder.items.forEach((item: any) => {
                            allSelected[item.product_id] = item.quantity - (item.refunded_quantity || 0);
                          });
                          setRefundItemsSelection(allSelected);
                        }}
                        className="text-[10px] font-bold uppercase underline hover:opacity-70"
                      >
                        Selecionar Todos
                      </button>
                    </div>
                    <div className="space-y-2">
                      {foundOrder.items.map((item: any) => {
                        const availableQty = item.quantity - (item.refunded_quantity || 0);
                        const selectedQty = refundItemsSelection[item.product_id] || 0;
                        
                        return (
                          <div key={item.product_id} className={`flex items-center justify-between p-4 border-2 transition-colors ${selectedQty > 0 ? "border-[#141414] bg-white" : "border-transparent bg-gray-50 opacity-60"}`}>
                            <div className="flex-1">
                              <div className="font-bold uppercase">{item.name}</div>
                              <div className="text-xs font-mono opacity-50">
                                R$ {item.price.toFixed(2)} / un | {item.quantity} un original
                                {item.refunded_quantity > 0 && ` (${item.refunded_quantity} já estornados)`}
                              </div>
                            </div>
                            
                            <div className="flex items-center gap-4">
                              {availableQty > 0 ? (
                                <div className="flex items-center gap-2">
                                  <button onClick={() => updateRefundQty(item.product_id, -1, availableQty)} className="p-1 border border-[#141414] hover:bg-[#F5F5F5]"><Minus className="w-4 h-4" /></button>
                                  <span className="font-mono font-bold w-8 text-center">{selectedQty}</span>
                                  <button onClick={() => updateRefundQty(item.product_id, 1, availableQty)} className="p-1 border border-[#141414] hover:bg-[#F5F5F5]"><Plus className="w-4 h-4" /></button>
                                </div>
                              ) : (
                                <span className="text-[10px] font-bold text-red-500 uppercase">Totalmente Estornado</span>
                              )}
                              <div className="w-24 text-right font-mono font-bold">
                                R$ {(selectedQty * item.price).toFixed(2)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="border-t-2 border-[#141414] pt-8">
                    <div className="flex flex-col md:flex-row gap-8 items-end">
                      <div className="flex-1 w-full">
                        <label className="block text-[10px] font-bold uppercase tracking-widest mb-2 opacity-50">Forma de Devolução</label>
                        <div className="grid grid-cols-3 gap-1">
                          {(["Pix", "Dinheiro", "Estorno Máquina"] as PaymentMethod[]).map(m => (
                            <button 
                              key={m}
                              onClick={() => setRefundPaymentMethod(m)}
                              className={`p-3 border border-[#141414] text-[10px] font-bold uppercase transition-all ${refundPaymentMethod === m ? "bg-[#141414] text-white" : "bg-white hover:bg-[#E4E3E0]"}`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>
                      
                      <div className="w-full md:w-64 bg-[#141414] text-white p-6 text-right">
                        <div className="text-[10px] font-bold uppercase opacity-50 mb-1">Total a Devolver</div>
                        <div className="text-4xl font-mono font-bold tracking-tighter">
                          R$ {Object.entries(refundItemsSelection).reduce((sum: number, [id, qty]) => {
                            const item = foundOrder.items.find((i: any) => i.product_id === Number(id));
                            return sum + (item.price * (qty as number));
                          }, 0).toFixed(2)}
                        </div>
                      </div>
                    </div>

                    <button 
                      onClick={processRefund}
                      className="w-full mt-8 bg-red-600 text-white py-6 uppercase font-bold tracking-[0.3em] hover:bg-red-700 transition-colors flex items-center justify-center gap-3 shadow-lg"
                    >
                      Confirmar Estorno e Devolução
                      <RotateCcw className="w-6 h-6" />
                    </button>
                  </div>
                </motion.div>
              )}
            </motion.div>
          </div>
        ) : view === "report" ? (
          <div className="h-full overflow-y-auto p-6 bg-[#DEDDD9]">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className="max-w-6xl mx-auto bg-white border-2 border-[#141414] p-8 shadow-[16px_16px_0px_0px_rgba(20,20,20,1)]"
            >
              <div className="flex justify-between items-start mb-8 border-b-2 border-[#141414] pb-6">
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <BarChart3 className="w-8 h-8" />
                    <h2 className="text-4xl font-serif italic font-bold uppercase">Fechamento do Evento</h2>
                  </div>
                  <p className="text-sm font-mono opacity-50 uppercase tracking-widest">Relatório consolidado de vendas e caixa</p>
                </div>
                <div className="flex items-center gap-4">
                  <button 
                    onClick={() => fetchReport(session?.id || 0)}
                    className="p-3 border-2 border-[#141414] hover:bg-[#F5F5F5] transition-colors shadow-[4px_4px_0px_0px_rgba(20,20,20,1)] active:shadow-none active:translate-x-[2px] active:translate-y-[2px]"
                    title="Atualizar Dados"
                  >
                    <RotateCcw className="w-5 h-5" />
                  </button>
                  {session && (
                    <button 
                      onClick={closeSession}
                      className="bg-red-600 text-white px-6 py-3 uppercase font-bold tracking-widest hover:bg-red-700 transition-colors flex items-center gap-2 shadow-lg"
                    >
                      Encerrar Evento <LogOut className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {!reportData ? (
                <div className="py-20 text-center italic opacity-50 uppercase tracking-widest">Carregando dados do relatório...</div>
              ) : (
                <div className="space-y-12">
                  {/* Top Stats Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="bg-[#F5F5F5] p-6 border border-[#141414]">
                      <div className="text-[10px] font-bold uppercase opacity-50 mb-1">Dinheiro em Caixa</div>
                      <div className="text-3xl font-mono font-bold">
                        R$ {(
                          (reportData?.session?.initial_cash || 0) + 
                          (reportData?.paymentMethods?.find((p: any) => p.payment_method === 'Dinheiro')?.total || 0) -
                          (reportData?.refunds?.find((p: any) => p.payment_method === 'Dinheiro')?.total || 0)
                        ).toFixed(2)}
                      </div>
                      <div className="text-[10px] mt-2 opacity-50">Inclui R$ {(reportData?.session?.initial_cash || 0).toFixed(2)} de fundo inicial</div>
                    </div>
                    <div className="bg-[#F5F5F5] p-6 border border-[#141414]">
                      <div className="text-[10px] font-bold uppercase opacity-50 mb-1">Total de Cortesias</div>
                      <div className="text-3xl font-mono font-bold">{reportData.courtesyCount} <span className="text-sm">un</span></div>
                      <div className="text-[10px] mt-2 opacity-50">Itens distribuídos sem custo</div>
                    </div>
                    <div className="bg-[#F5F5F5] p-6 border border-[#141414]">
                      <div className="text-[10px] font-bold uppercase opacity-50 mb-1">Total de Descontos</div>
                      <div className="text-3xl font-mono font-bold text-red-600">R$ {reportData.discounts.toFixed(2)}</div>
                      <div className="text-[10px] mt-2 opacity-50">Redução frente ao valor original</div>
                    </div>
                    <div className="bg-[#141414] text-white p-6 border border-[#141414]">
                      <div className="text-[10px] font-bold uppercase opacity-50 mb-1">Receita Bruta</div>
                      <div className="text-3xl font-mono font-bold">R$ {(reportData?.paymentMethods || []).reduce((sum: number, p: any) => sum + (p.total || 0), 0).toFixed(2)}</div>
                      <div className="text-[10px] mt-2 opacity-50">Soma de todos os pagamentos</div>
                    </div>
                  </div>

                  {/* Charts Section */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Sales by Flavor Chart */}
                    <div className="border-2 border-[#141414] p-6 bg-white">
                      <h3 className="font-bold uppercase tracking-widest text-sm mb-6 flex items-center gap-2">
                        <Beer className="w-4 h-4" /> Vendas por Sabor (Quantidade)
                      </h3>
                      <div className="h-[300px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={reportData.salesByFlavor}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E4E3E0" />
                            <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 'bold' }} />
                            <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10, fontFamily: 'monospace' }} />
                            <Tooltip 
                              contentStyle={{ backgroundColor: '#141414', border: 'none', color: '#fff' }}
                              itemStyle={{ color: '#fff', fontSize: 12, textTransform: 'uppercase' }}
                            />
                            <Bar dataKey="total_qty" fill="#141414" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Payment Methods Chart */}
                    <div className="border-2 border-[#141414] p-6 bg-white">
                      <h3 className="font-bold uppercase tracking-widest text-sm mb-6 flex items-center gap-2">
                        <PieChartIcon className="w-4 h-4" /> Distribuição de Pagamentos
                      </h3>
                      <div className="h-[300px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={reportData.paymentMethods}
                              cx="50%"
                              cy="50%"
                              innerRadius={60}
                              outerRadius={80}
                              paddingAngle={5}
                              dataKey="total"
                              nameKey="payment_method"
                            >
                              {reportData.paymentMethods.map((entry: any, index: number) => (
                                <Cell key={`cell-${index}`} fill={['#141414', '#5A5A40', '#F27D26', '#8E9299', '#D1D1D1'][index % 5]} />
                              ))}
                            </Pie>
                            <Tooltip />
                            <Legend verticalAlign="bottom" height={36}/>
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  </div>

                  {/* Detailed Tables */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Sales Table */}
                    <div>
                      <h3 className="font-bold uppercase tracking-widest text-sm mb-4">Detalhamento por Sabor</h3>
                      <div className="border border-[#141414]">
                        <table className="w-full text-left">
                          <thead className="bg-[#F5F5F5] border-b border-[#141414]">
                            <tr>
                              <th className="p-3 text-[10px] font-bold uppercase">Sabor</th>
                              <th className="p-3 text-[10px] font-bold uppercase text-right">Qtd</th>
                              <th className="p-3 text-[10px] font-bold uppercase text-right">Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reportData.salesByFlavor.map((s: any) => (
                              <tr key={s.name} className="border-b border-[#141414] last:border-0">
                                <td className="p-3 font-bold text-sm uppercase">{s.name}</td>
                                <td className="p-3 font-mono text-right">{s.total_qty}</td>
                                <td className="p-3 font-mono text-right">R$ {s.total_value.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Comparison & Summary */}
                    <div className="space-y-6">
                      <div className="border-2 border-[#141414] p-6 bg-[#F5F5F5]">
                        <h3 className="font-bold uppercase tracking-widest text-sm mb-4">Comparativo de Descontos</h3>
                        <div className="space-y-4">
                          <div className="flex justify-between items-center">
                            <span className="text-xs uppercase opacity-50">Valor Original (Sem Descontos)</span>
                            <span className="font-mono font-bold">R$ {reportData.originalValue.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between items-center text-red-600">
                            <span className="text-xs uppercase opacity-50">Total de Descontos Aplicados</span>
                            <span className="font-mono font-bold">- R$ {reportData.discounts.toFixed(2)}</span>
                          </div>
                          <div className="pt-4 border-t border-[#141414] flex justify-between items-center text-xl">
                            <span className="font-bold uppercase">Receita Realizada</span>
                            <span className="font-mono font-bold">R$ {(reportData.originalValue - reportData.discounts).toFixed(2)}</span>
                          </div>
                        </div>
                      </div>

                      <div className="border-2 border-[#141414] p-6 bg-white">
                        <h3 className="font-bold uppercase tracking-widest text-sm mb-4">Resumo de Estornos</h3>
                        <div className="space-y-2">
                          {reportData.refunds.length > 0 ? reportData.refunds.map((r: any) => (
                            <div key={r.payment_method} className="flex justify-between items-center">
                              <span className="text-xs uppercase opacity-50">{r.payment_method}</span>
                              <span className="font-mono font-bold text-red-600">R$ {r.total.toFixed(2)}</span>
                            </div>
                          )) : (
                            <div className="text-center italic opacity-30 text-xs uppercase">Nenhum estorno realizado</div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-center pt-8">
                    <button 
                      onClick={() => window.print()}
                      className="flex items-center gap-2 border-2 border-[#141414] px-8 py-4 uppercase font-bold tracking-widest hover:bg-[#141414] hover:text-white transition-all"
                    >
                      <Printer className="w-5 h-5" /> Imprimir Relatório Completo
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        ) : view === "tabs" ? (
          <div className="h-full flex bg-[#DEDDD9] p-6 gap-6">
            {/* Tabs List */}
            <div className="w-1/3 bg-white border-2 border-[#141414] flex flex-col shadow-[8px_8px_0px_0px_rgba(20,20,20,1)]">
              <div className="p-4 border-b border-[#141414] bg-[#F5F5F5] flex items-center gap-2">
                <User className="w-5 h-5" />
                <h2 className="font-bold uppercase tracking-widest text-sm">Histórico de Contas</h2>
              </div>
              <div className="flex-1 overflow-y-auto">
                {tabs.map(tab => (
                  <button 
                    key={tab.id}
                    onClick={() => {
                      setSelectedTab(tab);
                      fetchTabItems(tab.id);
                    }}
                    className={`w-full p-4 border-b border-[#141414] text-left flex justify-between items-center transition-colors ${selectedTab?.id === tab.id ? "bg-[#141414] text-white" : tab.status === 'closed' ? "bg-gray-100 opacity-70 hover:bg-gray-200" : "hover:bg-[#F5F5F5]"}`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <div className="font-bold uppercase">{tab.customer_name}</div>
                        {tab.status === 'closed' && (
                          <span className="text-[8px] bg-green-100 text-green-800 px-1 rounded border border-green-200 font-bold uppercase">FECHADA</span>
                        )}
                      </div>
                      <div className="text-[10px] opacity-50">
                        {tab.status === 'closed' ? `Paga via ${tab.payment_method} - R$ ${tab.final_total?.toFixed(2)}` : `Aberta em: ${new Date(tab.created_at).toLocaleString()}`}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                ))}
                {tabs.length === 0 && (
                  <div className="p-10 text-center opacity-30 italic">Nenhuma conta aberta</div>
                )}
              </div>
            </div>

            {/* Tab Details */}
            <div className="flex-1 bg-white border-2 border-[#141414] flex flex-col shadow-[8px_8px_0px_0px_rgba(20,20,20,1)]">
              {selectedTab ? (
                <>
                  <div className="p-4 border-b border-[#141414] bg-[#F5F5F5] flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <Settings className="w-5 h-5" />
                      <h2 className="font-bold uppercase tracking-widest text-sm">Detalhes: {selectedTab.customer_name}</h2>
                    </div>
                    <button onClick={() => setSelectedTab(null)}><X className="w-5 h-5" /></button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-6">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b border-[#141414] text-left">
                          <th className="pb-2 text-[10px] uppercase font-bold opacity-50">Produto</th>
                          <th className="pb-2 text-[10px] uppercase font-bold opacity-50">Qtd</th>
                          <th className="pb-2 text-[10px] uppercase font-bold opacity-50">Preço</th>
                          <th className="pb-2 text-[10px] uppercase font-bold opacity-50 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tabItems.map((item, idx) => (
                          <tr key={idx} className="border-b border-[#F5F5F5]">
                            <td className="py-3 font-bold uppercase text-sm">{item.name}</td>
                            <td className="py-3 font-mono">{item.quantity}</td>
                            <td className="py-3 font-mono text-xs">R$ {item.price.toFixed(2)}</td>
                            <td className="py-3 font-mono font-bold text-right">R$ {(item.quantity * item.price).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="p-6 border-t-2 border-[#141414] bg-[#F5F5F5]">
                    <div className="flex justify-between items-end mb-6">
                      <span className="text-xs uppercase font-bold opacity-50">
                        {selectedTab.status === 'closed' ? 'Total Pago' : 'Total Acumulado'}
                      </span>
                      <span className="text-4xl font-mono font-bold tracking-tighter">
                        R$ {selectedTab.status === 'closed' ? selectedTab.final_total?.toFixed(2) : (paymentMethod === "Cortesia" ? "0,00" : paymentMethod === "Desconto" && discountTotal ? discountTotal : tabItems.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2))}
                      </span>
                    </div>

                    {selectedTab.status === 'open' ? (
                      <>
                        {/* Conditional Payment Fields for Tabs */}
                        <AnimatePresence mode="wait">
                          {paymentMethod === "Dinheiro" && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="space-y-2 overflow-hidden mb-4">
                              <div className="flex gap-2">
                                <div className="flex-1">
                                  <label className="text-[10px] font-bold uppercase opacity-50">Recebido</label>
                                  <input 
                                    type="text"
                                    placeholder="0,00"
                                    value={amountReceived}
                                    onChange={(e) => setAmountReceived(formatCurrency(e.target.value))}
                                    className="w-full border border-[#141414] p-2 font-mono text-xl focus:outline-none bg-white"
                                  />
                                </div>
                                <div className="flex-1">
                                  <label className="text-[10px] font-bold uppercase opacity-50">Troco</label>
                                  <div className="w-full border border-[#141414] p-2 font-mono text-xl bg-white text-green-600 font-bold">
                                    R$ {Math.max(0, parseCurrency(amountReceived) - tabItems.reduce((sum, item) => sum + item.price * item.quantity, 0)).toFixed(2)}
                                  </div>
                                </div>
                              </div>
                            </motion.div>
                          )}

                          {paymentMethod === "Desconto" && (
                            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden mb-4">
                              <label className="text-[10px] font-bold uppercase opacity-50">Novo Valor Total</label>
                              <input 
                                type="text"
                                placeholder="0,00"
                                value={discountTotal}
                                onChange={(e) => setDiscountTotal(formatCurrency(e.target.value))}
                                className="w-full border border-[#141414] p-2 font-mono text-xl focus:outline-none bg-white"
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <div className="flex gap-4">
                          <div className="flex-1 grid grid-cols-3 gap-1">
                            {(["Pix", "Débito", "Crédito", "Dinheiro", "Cortesia", "Desconto"] as PaymentMethod[]).map(m => (
                              <button 
                                key={m}
                                onClick={() => setPaymentMethod(m)}
                                className={`p-2 border border-[#141414] text-[10px] font-bold uppercase transition-all ${paymentMethod === m ? "bg-[#141414] text-white" : "bg-white hover:bg-[#E4E3E0]"}`}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                          <button 
                            disabled={paymentMethod === "Dinheiro" && parseCurrency(amountReceived) < tabItems.reduce((sum, item) => sum + item.price * item.quantity, 0)}
                            onClick={() => closeTab(selectedTab)}
                            className="flex-1 bg-[#141414] text-white py-4 uppercase font-bold tracking-widest flex items-center justify-center gap-2 hover:bg-black transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,0.2)] active:shadow-none disabled:opacity-30"
                          >
                            Encerrar e Pagar
                            <CheckCircle2 className="w-5 h-5" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="bg-green-50 border border-green-200 p-4 text-center">
                        <div className="text-green-800 font-bold uppercase text-sm mb-1">Conta Encerrada</div>
                        <div className="text-green-600 text-xs uppercase font-bold">
                          Paga via {selectedTab.payment_method} em {new Date(selectedTab.created_at).toLocaleDateString()}
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center opacity-20 italic">
                  <User className="w-20 h-20 mb-4" />
                  <p className="text-lg uppercase font-bold tracking-widest">Selecione uma conta para gerenciar</p>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}
