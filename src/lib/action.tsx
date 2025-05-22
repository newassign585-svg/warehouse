"use server"

import { z } from "zod"

const loginSchema = z.object({
  employeeId: z.string().min(1),
  password: z.string().min(1),
  shift: z.string().min(1),
})

export async function loginUser(formData: FormData) {
  const validatedFields = loginSchema.safeParse({
    employeeId: formData.get("employeeId"),
    password: formData.get("password"),
    shift: formData.get("shift"),
  })

  if (!validatedFields.success) {
    return {
      error: "Invalid form data",
    }
  }

  const { employeeId, shift } = validatedFields.data

  // In a real application, you would:
  // 1. Authenticate the user
  // 2. Record the login timestamp in the database
  // 3. Create a session or JWT token

  const timestamp = new Date().toISOString()

  console.log(`User ${employeeId} logged in at ${timestamp} for ${shift}`)

  // Example database record (pseudocode)
  // await db.loginRecords.create({
  //   data: {
  //     employeeId,
  //     shift,
  //     timestamp,
  //   }
  // })

  return {
    success: true,
  }
}
