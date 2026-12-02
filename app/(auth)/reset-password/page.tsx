import { ResetPasswordForm } from "./ResetPasswordForm"
import { ArrowLeft } from "lucide-react"
import { cancelPasswordRecovery } from "../actions"

export default async function ResetPasswordPage(props: { 
    searchParams: Promise<{ message?: string }> 
}) {
    const searchParams = await props.searchParams
    
    return (
        <div className="space-y-4">
            <form action={cancelPasswordRecovery}>
                <button type="submit" className="inline-flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 cursor-pointer">
                    <ArrowLeft className="h-4 w-4" />
                    Back to Login
                </button>
            </form>
            <ResetPasswordForm message={searchParams.message} />
        </div>
    )
}
