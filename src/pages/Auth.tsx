import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Card } from "../components/ui/card";
import { Eye, EyeOff, ArrowRight, ArrowLeft } from "lucide-react";
import { useAuthContext } from "../contexts/AuthContext";
import { resolveSignedInDestination } from "../services/signInDestination";
export default function Auth() {
    const navigate = useNavigate();
    const { login, loading, error, } = useAuthContext();
    const [activeTab, setActiveTab] = useState<"login" | "signup">("login");
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [otpSent, setOtpSent] = useState(false);
    const [otpVerified, setOtpVerified] = useState(false);
    const [otp, setOtp] = useState("");
    const [countdown, setCountdown] = useState(0);
    const [formData, setFormData] = useState({
        email: "",
        password: "",
        first_name: "",
        last_name: "",
        password1: "",
        password2: "",
    });
    useEffect(() => {
        let timer: NodeJS.Timeout;
        if (countdown > 0) {
            timer = setTimeout(() => setCountdown(countdown - 1), 1000);
        }
        return () => clearTimeout(timer);
    }, [countdown]);
    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const { name, value } = e.target;
        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }));
    };
    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const normalizedEmail = formData.email.trim().toLowerCase();
            await login(normalizedEmail, formData.password);
            {
                navigate(await resolveSignedInDestination(), { replace: true });
                return;
            }
        }
        catch (err) {
        }
    };
    return (<div className="min-h-screen bg-slate-50 py-10">
      {/* page padding changed to match landing (less empty side area) */}
      <div className="w-full px-4 sm:px-8 lg:px-16">
        <div className="flex justify-center">
          <div className="w-full max-w-md">
            <Card className="p-6 sm:p-8 border border-slate-200 rounded-2xl shadow-sm bg-white">
              <div className="text-center mb-6">
                <div className="flex items-center justify-center gap-3 mb-3">
                  {/* <div className="h-10 w-10 rounded-lg overflow-hidden bg-slate-100 flex items-center justify-center">
<img
src="/images/networknote_final_logo_1 (2).jpg"
alt="Digital Resume Logo"
className="h-full w-full object-cover"
/>
</div> */}

                  <div>
                    <span className="text-xl font-bold text-slate-900 font-noto">
                      Digital Resume
                    </span>
                    <div className="text-xs text-slate-400">Email Intelligence</div>
                  </div>
                </div>

                <p className="text-slate-600 text-sm">
                  Join thousands of professionals getting their dream jobs
                </p>
              </div>

              {error && (<div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                  {error}
                </div>)}

              <div className="text-center mb-8">
                <h2 className="text-3xl font-bold text-slate-900">Login</h2>
              </div>

              <div className="tab-content">
                {/* LOGIN */}
                <div className={`space-y-4 ${activeTab === "login" ? "block" : "hidden"}`}>
                  <form onSubmit={handleLogin}>
                    <div className="mb-4">
                      <label className="block text-slate-900 font-semibold mb-2 text-sm">
                        Email Address
                      </label>
                      <Input type="email" name="email" value={formData.email} onChange={handleInputChange} onInput={(e: any) => e.target.value = e.target.value.toLowerCase()} className="w-full h-12 px-4 border border-slate-300 rounded-lg focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100 transition-all" placeholder="Enter your email" required/>
                    </div>

                    <div className="mb-6">
                      <label className="block text-slate-900 font-semibold mb-2 text-sm">
                        Password
                      </label>
                      <div className="relative">
                        <Input type={showPassword ? "text" : "password"} name="password" value={formData.password} onChange={handleInputChange} className="w-full h-12 px-4 pr-12 border border-slate-300 rounded-lg focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100 transition-all" placeholder="Enter your password" required/>
                        <button type="button" className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-500 hover:text-slate-700 transition-colors" onClick={() => setShowPassword(!showPassword)}>
                          {showPassword ? <EyeOff className="h-5 w-5"/> : <Eye className="h-5 w-5"/>}
                        </button>
                      </div>
                    </div>

                    <Button type="submit" disabled={loading} className="w-full h-12 bg-slate-900 text-white font-semibold rounded-lg transition-all duration-300 hover:bg-slate-800 hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed">
                      {loading ? "Signing In..." : "Sign In"} <ArrowRight className="ml-2 h-4 w-4"/>
                    </Button>
                  </form>

                  <div className="text-center mt-4">
                    <span className="text-slate-500 text-sm">
                      Entered the wrong email during registration?
                    </span>
                    <br />
                    <button type="button" onClick={() => navigate("/email-correction")} className="text-cyan-700 hover:text-cyan-900 font-semibold text-sm underline-offset-2 hover:underline transition-colors">
                      Request Email Correction
                    </button>
                  </div>
                </div>

                {/* SIGNUP */}

              </div>

              <div className="text-center mt-6">
                <button onClick={() => navigate("/")} className="text-slate-600 hover:text-slate-800 transition-colors flex items-center justify-center gap-2">
                  <ArrowLeft className="h-4 w-4"/>
                  Back to Home
                </button>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>);
}
