import LoginFormLoading from "./login-form/page"

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="relative w-full max-w-md mx-auto">
        <div className="absolute -top-16 left-1/2 -translate-x-1/2">
        </div>
        <div className="w-full p-6 bg-white border border-gray-200 rounded-lg shadow-sm">
          <h1 className="text-2xl font-semibold text-center text-gray-800 mb-8">Shraddha Enterprises</h1>
          <LoginFormLoading />
        </div>
      </div>
    </main>
  )
}
