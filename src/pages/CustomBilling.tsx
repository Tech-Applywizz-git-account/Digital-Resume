import React,{useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import {CreditCard,Check,Menu} from 'lucide-react';
import {useAuth} from '../contexts/AuthContext';
import {getOwnerBilling,type OwnerBilling,type OwnerPayment} from '../services/ownerBilling';
const PREMIUM_PRICE=9.99;
const CREDITS_PER_PURCHASE=3;
export default function CustomBilling(){
 const {user}=useAuth();const navigate=useNavigate();
 const [sidebarOpen,setSidebarOpen]=useState(false);
 const [data,setData]=useState<OwnerBilling|null>(null);const [error,setError]=useState('');
 const [dismissed,setDismissed]=useState(false);
  useEffect(()=>{
    if(!user){setData(null);return;}
    let disposed=false;let pending=false;
    const refresh=async()=>{
      if(pending||document.visibilityState==='hidden')return;pending=true;
      try{const next=await getOwnerBilling();if(!disposed){setData(next);setError('');}}
      catch(error){if(!disposed)setError(error instanceof Error?error.message:'Unable to load billing.');}
      finally{pending=false;}
    };
    void refresh();const interval=window.setInterval(()=>void refresh(),60000);
    const onFocus=()=>void refresh();window.addEventListener('focus',onFocus);document.addEventListener('visibilitychange',onFocus);
    return()=>{disposed=true;window.clearInterval(interval);window.removeEventListener('focus',onFocus);document.removeEventListener('visibilitychange',onFocus);};
  },[user?.id]);

 const paymentHistory=data?.payments??[];const credits=data?.credits??0;const loadingHistory=!data&&!error;
 const isPremiumActive=credits>0&&paymentHistory.some(p=>p.status==='completed'&&Number(p.amount)===PREMIUM_PRICE);
 const effectiveTransaction=paymentHistory.find(p=>p.status==='completed')??null;
 const shouldShowSuccessCard=!dismissed&&isPremiumActive&&!!effectiveTransaction;
 const paymentSuccess=false;const priceLabel='$'+PREMIUM_PRICE.toFixed(2);const baseCredits=credits;
 const closeSuccessCard=()=>setDismissed(true);
 const handleLogout=()=>navigate('/auth'); // Sidebar has already revoked the session.
 const renderMethod=(mode?:string|null)=>!mode?'PayPal':mode==='paypal'?'Wallet (PayPal)':mode==='card'?'Card':mode;
 const renderDate=(p:OwnerPayment)=>new Date(p.finished_at||p.created_at).toLocaleDateString();
 const renderAmount=(p:OwnerPayment)=>(p.currency==='GBP'?'£':'$')+Number(p.amount).toFixed(2);
  // ───────────────── Plans ─────────────────
  const plans = [
    // {
    //   key: "free",
    //   name: "Base Plan",
    //   price: "$12.99",
    //   period: "forever",
    //   features: [
    //     "3 Digital Resume Credits",
    //     "Basic video recording",
    //     "Standard resume upload",
    //   ],
    //   current: !isPremiumActive,
    // },
    {
      key: "premium",
      name: "Premium Top-Up",
      price: priceLabel,
      period: "3 credits",
      features: [
        "3 Additional Credits",
        "HD video recording",
        "Advanced analytics",
        "Priority support",
      ],
      current: isPremiumActive,
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile overlay for sidebar */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div
        className={`fixed lg:static inset-y-0 left-0 z-50 w-auto transform ${sidebarOpen ? "translate-x-0" : "-translate-x-full"
          } lg:translate-x-0 transition-transform duration-300 ease-in-out`}
      >
        <Sidebar userEmail={user?.email || ""} onLogout={handleLogout} />
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Mobile header */}
        <div className="lg:hidden flex items-center justify-between p-4 bg-white border-b border-slate-200">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-md text-slate-700 hover:bg-slate-50 focus:outline-none"
          >
            <Menu className="h-6 w-6" />
          </button>

          <div className="flex items-center gap-3">
            <div className="font-semibold text-slate-900">CareerCast</div>
          </div>

          <div className="w-10" />
        </div>

        {/* Toast container */}
        <div id="toast-container" className="fixed top-4 right-4 z-50" />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8">
          <div className="w-full px-0 sm:px-8 lg:px-16">
            <div className="max-w-6xl mx-auto">
              {/* Header */}
              <div className="mb-6 sm:mb-8">
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
                  Billing & Payment
                </h1>
                <p className="text-slate-600 text-sm sm:text-base">
                  Manage your subscription, payment methods, and billing history
                </p>
              </div>

              {/* Credits Status Banner */}
              {/* <div className="mb-8 bg-white rounded-xl shadow-sm border border-slate-200 p-6 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">Credits Remaining</h2>
                  <p className="text-slate-600">Use credits to create new Digital Resumes</p>
                </div>
                <div className="flex items-center gap-2">
                  <Zap className={`h-6 w-6 ${credits > 0 ? 'text-emerald-500' : 'text-red-500'}`} />
                  <span className={`text-2xl font-bold ${credits > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    {credits}
                  </span>
                </div>
              </div> */}

              {/* Success / Active Premium Card */}
              {shouldShowSuccessCard && effectiveTransaction && (
                <div className="mb-8 bg-white rounded-xl shadow-lg border border-cyan-100 overflow-hidden">
                  <div className="bg-cyan-600 px-6 py-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xl font-bold text-white">
                        {paymentSuccess ? "Payment Successful" : "Active Premium Plan"}
                      </h2>
                      <Check className="h-8 w-8 text-white" />
                    </div>
                  </div>

                  <div className="p-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {/* Transaction details */}
                      <div>
                        <h3 className="text-lg font-semibold text-slate-900 mb-4">
                          Transaction Details
                        </h3>
                        <div className="space-y-3">
                          <div className="flex justify-between">
                            <span className="text-slate-600">Transaction ID:</span>
                            <span className="font-mono text-slate-900">
                              {effectiveTransaction.transaction_id ??
                                effectiveTransaction.paypal_order_id ??
                                effectiveTransaction.id ??
                                "N/A"}
                            </span>
                          </div>

                          <div className="flex justify-between">
                            <span className="text-slate-600">Date:</span>
                            <span className="text-slate-900">
                              {new Date(
                                effectiveTransaction.finished_at ||
                                effectiveTransaction.created_at
                              ).toLocaleString()}
                            </span>
                          </div>

                          <div className="flex justify-between">
                            <span className="text-slate-600">Amount:</span>
                            <span className="text-slate-900 font-semibold">
                              {renderAmount(effectiveTransaction)}
                            </span>
                          </div>

                          <div className="flex justify-between">
                            <span className="text-slate-600">Payment Method:</span>
                            <span className="text-slate-900">
                              {renderMethod(effectiveTransaction.payment_mode)}
                            </span>
                          </div>

                          <div className="flex justify-between">
                            <span className="text-slate-600">Status:</span>
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                              {effectiveTransaction.status}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Subscription details */}
                      <div>
                        <h3 className="text-lg font-semibold text-slate-900 mb-4">
                          Plan Details
                        </h3>
                        <div className="space-y-3">
                          <div className="flex justify-between">
                            <span className="text-slate-600">Plan:</span>
                            <span className="font-semibold text-slate-900">Premium Top-Up</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">Credits Added:</span>
                            <span className="text-slate-900">+{CREDITS_PER_PURCHASE}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-slate-600">Total Credits:</span>
                            <span className="text-slate-900 font-bold">{credits}</span>
                          </div>
                          {isPremiumActive && (
                            <div className="flex justify-between">
                              <span className="text-slate-600">Status:</span>
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                                Active
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 pt-6 border-t border-slate-200 flex flex-col sm:flex-row justify-end gap-3">
                      <button
                        onClick={closeSuccessCard}
                        className="px-4 py-2 border border-slate-300 rounded-md shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50"
                      >
                        Close
                      </button>

                      <button
                        onClick={() => window.print()}
                        className="px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-slate-900 hover:bg-slate-800"
                      >
                        Print Receipt
                      </button>
                    </div>
                  </div>
                </div>
              )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 mb-8 sm:mb-12">
                    {plans.map((plan) => {
                      const isPremiumPlan = plan.key === "premium";
                      const isCurrent = plan.current;

                      return (
                        <div
                          key={plan.key}
                          className={`bg-white rounded-lg sm:rounded-xl shadow-sm border-2 ${isCurrent ? "border-cyan-600" : "border-slate-200"
                            } overflow-hidden hover:shadow-lg transition-all duration-300`}
                        >
                          {isCurrent && (
                            <div className="bg-cyan-600 text-white text-center py-2 text-xs sm:text-sm font-semibold">
                              Current Plan
                            </div>
                          )}

                          <div className="p-4 sm:p-6 space-y-4">
                            <div className="flex items-center justify-between">
                              <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                                {plan.name}
                              </h3>

                              {plan.key === "free" && (
                                <div className={`text-xs sm:text-sm px-3 py-1 rounded-full font-semibold ${baseCredits > 0 ? "bg-orange-100 text-orange-800" : "bg-red-100 text-red-800"
                                  }`}>
                                  {baseCredits > 0 ? `${baseCredits} Credits` : "No Credits"}
                                </div>
                              )}

                              {plan.key === "premium" && (
                                <div className="bg-cyan-100 text-cyan-800 text-xs sm:text-sm px-3 py-1 rounded-full font-semibold">
                                  +3 Credits
                                </div>
                              )}
                            </div>

                            <div className="mb-2 sm:mb-4">
                              <span className="text-3xl sm:text-4xl font-bold text-slate-900">
                                {plan.price}
                              </span>
                              <span className="text-slate-600 text-sm sm:text-base">
                                /{plan.period}
                              </span>
                            </div>

                            <ul className="space-y-2 sm:space-y-3 mb-4 sm:mb-6">
                              {plan.features.map((f) => (
                                <li
                                  key={f}
                                  className="flex items-start gap-2 text-xs sm:text-sm text-slate-600"
                                >
                                  <Check className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-600 flex-shrink-0 mt-0.5" />
                                  <span>{f}</span>
                                </li>
                              ))}
                            </ul>

                            <button type="button" disabled className="w-full py-3 rounded-lg font-semibold bg-slate-100 text-slate-500 cursor-not-allowed">Online checkout unavailable</button>
                            <p className="text-xs text-slate-500">Contact your administrator to add credits.</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
              {/* Info about secure processing */}
              <div className="bg-white rounded-lg border border-slate-200 p-4 sm:p-6 mb-8">
                <h3 className="text-lg font-semibold text-slate-900 mb-2">
                  Secure Payment Processing
                </h3>
                <p className="text-slate-600 text-sm sm:text-base mb-3">
                  Online checkout is currently unavailable. Payments and credit updates are handled by your administrator.
                </p>
                <div className="flex items-center gap-2">
                  <div className="bg-slate-50 px-3 py-1 rounded-full border border-slate-200">
                    <span className="text-slate-900 font-medium text-sm">PayPal</span>
                  </div>
                  <span className="text-slate-500 text-xs">SSL Encrypted</span>
                </div>
              </div>

              {error && <p role="alert" className="mb-4 text-red-700">{error}</p>}
              {/* Payment history */}
              <div className="bg-white rounded-lg sm:rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 mb-8">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-4 sm:mb-6">
                  Payment History
                </h2>

                {loadingHistory ? (
                  <div className="text-center py-8">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-cyan-600" />
                    <p className="mt-2 text-slate-600">Loading payment history...</p>
                  </div>
                ) : paymentHistory.length > 0 ? (
                  <div className="overflow-x-auto -mx-4 sm:mx-0">
                    <table className="min-w-full divide-y divide-slate-200">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                            Transaction
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                            Date
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                            Amount
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                            Method
                          </th>
                          <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                            Status
                          </th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-slate-200">
                        {paymentHistory.map((p) => (
                          <tr key={p.id}>
                            <td className="px-4 py-4 whitespace-nowrap text-sm font-medium text-slate-900">
                              {(p.transaction_id ?? p.paypal_order_id ?? p.id)
                                .toString()
                                .slice(0, 12)}
                              …
                            </td>
                            <td className="px-4 py-4 whitespace-nowrap text-sm text-slate-600">
                              {renderDate(p)}
                            </td>
                            <td className="px-4 py-4 whitespace-nowrap text-sm text-slate-600">
                              {renderAmount(p)}
                            </td>
                            <td className="px-4 py-4 whitespace-nowrap text-sm text-slate-600">
                              {renderMethod(p.payment_mode)}
                            </td>
                            <td className="px-4 py-4 whitespace-nowrap">
                              <span
                                className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${p.status === "completed"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : p.status === "pending"
                                    ? "bg-yellow-100 text-yellow-800"
                                    : "bg-red-100 text-red-800"
                                  }`}
                              >
                                {p.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-center py-8">
                    <CreditCard className="mx-auto h-12 w-12 text-slate-400" />
                    <h3 className="mt-2 text-sm font-medium text-slate-900">
                      No payment history
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      You haven't made any payments yet.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}

