import Image from "next/image"
import LoginFormLoading from "./login-form/page"

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="relative w-full max-w-md mx-auto">
        <div className="w-full p-6 bg-white border border-gray-200 rounded-2xl shadow-sm">
          <div className="flex flex-col items-center justify-center mb-6">
            <div className="w-16 h-16 rounded-2xl border border-gray-100 shadow-sm bg-white p-1 mb-3 flex items-center justify-center overflow-hidden">
              <Image
                src="/icon.png"
                alt="DockFlow Logo"
                width={56}
                height={56}
                className="object-contain"
                priority
              />
            </div>
            <h1 className="text-2xl font-semibold text-center text-gray-800">Shraddha Enterprises</h1>
            <p className="text-xs text-gray-400 mt-1">DockFlow Management System</p>
          </div>
          <LoginFormLoading />
        </div>
      </div>
    </main>
  )
}
